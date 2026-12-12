"""Cached ERCOT AS prices via open-source gridstatus; never substitute DA for RT.

DA: NP4-188-CD, hourly capacity clearing prices, get_as_prices.
RT: NP6-796-ER annual 15-min settlement MCPC workbook, parsed by Ercot.parse_doc.
The weekly archive is lagged. Missing coverage remains missing, never zero-filled.
"""
from __future__ import annotations
import io
import logging
import zipfile
import pandas as pd
import requests
from gridstatus import Ercot
from data.fetch_prices import RAW_DIR, _api_client, _throttle
from model.ancillary import PRODUCTS, RTC_DATE

log = logging.getLogger(__name__)

DA_COLUMNS = dict(zip(PRODUCTS, ('Regulation Up', 'Regulation Down', 'Responsive Reserves',
                               'ERCOT Contingency Reserve Service', 'Non-Spinning Reserves')))


def normalize_as(frame, market):
    """Normalize parsed gridstatus tables to unique UTC intervals, rejecting conflicts."""
    if market == 'DA':
        out = frame[['Interval Start', *DA_COLUMNS.values()]].rename(columns={v:k for k,v in DA_COLUMNS.items()})
        out = out.rename(columns={'Interval Start':'interval_start_utc'})
    elif market == 'RT':
        f = frame[frame['AS Type'].isin(PRODUCTS)].copy()
        # pivot deliberately rejects duplicate products: no silent price averaging.
        out = f.pivot(index='Interval Start', columns='AS Type', values='MCPC').reset_index()
        out = out.rename(columns={'Interval Start':'interval_start_utc'})
    else:
        raise ValueError('AS market must be DA or RT')
    out['interval_start_utc'] = pd.to_datetime(out['interval_start_utc'], utc=True)
    out = out[['interval_start_utc', *PRODUCTS]].sort_values('interval_start_utc')
    for k in PRODUCTS:
        out[k] = pd.to_numeric(out[k], errors='raise')
    if out['interval_start_utc'].duplicated().any() or out[list(PRODUCTS)].isna().any().any():
        raise ValueError('Duplicate or missing AS prices')
    return out.reset_index(drop=True)


def parse_rt_workbook(blob):
    """ERCOT workbook has a report-info sheet and month sheets with header on row 9."""
    x = pd.ExcelFile(io.BytesIO(blob))
    frames = [pd.read_excel(x, sheet_name=s, header=8) for s in x.sheet_names if s != 'Report Info']
    raw = pd.concat(frames, ignore_index=True).dropna(subset=['Delivery Date'])
    raw = raw.rename(columns={'Delivery Date':'DeliveryDate', 'Delivery Hour':'DeliveryHour',
                            'Delivery Interval':'DeliveryInterval', 'Repeated Hour Flag':'DSTFlag'})
    raw['DeliveryDate'] = pd.to_datetime(raw['DeliveryDate']).dt.strftime('%m/%d/%Y')
    parsed = Ercot().parse_doc(raw)
    return normalize_as(parsed, 'RT')


def fetch_as(year, market, api=None, refresh=False):
    RAW_DIR.mkdir(exist_ok=True)
    path = RAW_DIR / f'ANCILLARY_{market}_{year}.parquet'
    if path.exists() and not refresh:
        return pd.read_parquet(path)
    api = api or _api_client()
    if market == 'DA':
        end = min(pd.Timestamp(f'{year+1}-01-01', tz='US/Central'),
                  pd.Timestamp.now(tz='US/Central').normalize())
        _throttle()
        # API bulk archive fetch, one daily document per operating day.
        frame = api.get_as_prices(f'{year}-01-01', end=end)
        out = normalize_as(frame, 'DA')
    elif market == 'RT':
        if year < 2025:
            raise ValueError('RT AS prices do not exist before RTC+B')
        # The public annual archive keeps completed years available too.
        ercot = Ercot()
        _throttle()
        doc = ercot._get_document(report_type_id=25570, constructed_name_contains=f'MCPC_{year}.')
        response = requests.get(doc.url, timeout=(10, 120))
        response.raise_for_status()
        blob = response.content
        # Some MIS links wrap a workbook in a ZIP; XLSX itself is also a ZIP.
        with zipfile.ZipFile(io.BytesIO(blob)) as z:
            workbooks = [n for n in z.namelist() if n.lower().endswith('.xlsx')]
            if workbooks:
                blob = z.read(workbooks[0])
        out = parse_rt_workbook(blob)
        out = out[out.interval_start_utc >= pd.Timestamp(RTC_DATE, tz='US/Central').tz_convert('UTC')]
    else:
        raise ValueError('AS market must be DA or RT')
    if out.empty:
        raise ValueError(f'No {market} ancillary prices for {year}')
    out.to_parquet(path, index=False)
    return out


# ---- Real-time clearing prices for capacity, one month at a time (V8 fleet scorecard) ----------------------------
# NP6-331-CD "Real-Time Clearing Prices for Capacity by 15-Minute Settlement Interval" is in the public API archive: one
# small file per 15 minutes with five rows (ECRS, NSPIN, REGDN, REGUP, RRS). Same download path as data/fetch_all_nodes.py.
# The annual workbook fetch_as(year, "RT") needs www.ercot.com, which is slow or blocked from some networks.

RT_MCPC_REPORT = 'np6-331-cd'


def rt_mcpc_path(month: str):
    return RAW_DIR / f'ANCILLARY_RT15_{month}.parquet'


def parse_rt_mcpc(blobs: list[tuple[bytes, str]], month: str) -> pd.DataFrame:
    """Tidy 15-minute RT AS prices (UTC interval start, one column per product) for delivery dates in `month` (YYYY-MM).

    `blobs` is [(zip bytes, post time)]. A re-posted interval is won by the latest post; an interval with a missing
    product is dropped, never zero-filled.
    """
    from data.fetch_all_nodes import _interval_starts, _read
    frames = []
    for blob, posted in blobs:
        df = _read(blob)
        df['posted'] = posted
        frames.append(df)
    raw = pd.concat(frames, ignore_index=True)
    dates = pd.to_datetime(raw['DeliveryDate'], format='%m/%d/%Y')
    raw = raw[dates.dt.strftime('%Y-%m') == month]
    raw = raw.rename(columns={'RepeatedHourFlag': 'DSTFlag'})
    key = ['DeliveryDate', 'DeliveryHour', 'DeliveryInterval', 'DSTFlag']
    keys = raw[key].drop_duplicates().reset_index(drop=True)
    keys['interval_start_utc'] = _interval_starts(keys[key]).to_numpy()
    raw = raw.merge(keys, on=key, how='left')
    raw = raw[raw['ASType'].isin(PRODUCTS)].sort_values('posted')
    raw = raw.drop_duplicates(['interval_start_utc', 'ASType'], keep='last')
    out = raw.pivot(index='interval_start_utc', columns='ASType', values='MCPC')
    out = out.dropna(subset=list(PRODUCTS)).reset_index()
    out['interval_start_utc'] = pd.to_datetime(out['interval_start_utc'], utc=True)
    out.columns.name = None
    return out[['interval_start_utc', *PRODUCTS]].sort_values('interval_start_utc').reset_index(drop=True)


def _download_tolerant(api, report: str, ids: list[str]) -> dict[str, bytes]:
    """download_docs, but a document the archive refuses (HTTP 400, seen once in May 2026) is skipped, not fatal.

    A failing batch is split in halves until the bad document is alone; its interval is then absent from the month."""
    from data.fetch_all_nodes import download_docs
    try:
        return download_docs(api, report, ids)
    except requests.exceptions.HTTPError as err:
        if err.response is None or err.response.status_code != 400:
            raise
        if len(ids) == 1:
            log.warning('%s: document %s refused by the archive (400); its interval is left out', report, ids[0])
            return {}
        half = len(ids) // 2
        return {**_download_tolerant(api, report, ids[:half]), **_download_tolerant(api, report, ids[half:])}


def fetch_rt_mcpc_month(month: str, api=None, refresh=False) -> pd.DataFrame:
    """RT MCPC for one month from the cache or the ERCOT archive (cache: data/raw/ANCILLARY_RT15_{YYYY-MM}.parquet)."""
    from data.fetch_all_nodes import BATCH, list_docs
    path = rt_mcpc_path(month)
    if path.exists() and not refresh:
        return pd.read_parquet(path)
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    api = api or _api_client()
    first = pd.Timestamp(f'{month}-01')
    nxt = first + pd.offsets.MonthBegin(1)
    docs = list_docs(api, RT_MCPC_REPORT, first, nxt + pd.Timedelta(hours=2))
    if not docs:
        raise RuntimeError(f'No {RT_MCPC_REPORT} archive files for {month}')
    files: dict[str, bytes] = {}
    for i in range(0, len(docs), BATCH):
        files.update(_download_tolerant(api, RT_MCPC_REPORT, [d for d, _ in docs[i:i + BATCH]]))
    out = parse_rt_mcpc([(files[d], posted) for d, posted in docs if d in files], month)
    if out.empty:
        raise ValueError(f'No RT ancillary prices for {month}')
    out.to_parquet(path, index=False)
    return out
