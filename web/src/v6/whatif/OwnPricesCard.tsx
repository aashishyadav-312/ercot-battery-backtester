// "Use my prices" (v6 Step 8): one CSV of prices, read in the browser, run as the location "My prices". The file is never sent
// anywhere and is not in the address, so a link to the page cannot carry it; the card says both.
import { useRef, useState } from 'react';
import { downloadCsv } from '../../data/format';
import { OWN_LABEL, hasOwnPrices, ownYear } from '../prices/own';
import { OwnPricesError, buildOwnFile, ownRowsText, parseOwnCsv, templateRows, yearFor, type OwnParsed } from './ownCsv';
import classes from '../../pages/Studio.module.css';
import mine from './WhatIf.module.css';

interface Props {
  /** Year of the scenario now: the upload is held under this year when its length fits. */
  year: number;
  /** True while the scenario runs on My prices. */
  active: boolean;
  onLoaded: (file: ReturnType<typeof buildOwnFile>, parsed: OwnParsed) => void;
  onClear: () => void;
  onUse: () => void;
}

export function OwnPricesCard({ year, active, onLoaded, onClear, onUse }: Props) {
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const held = hasOwnPrices();

  async function pick(file: File | undefined) {
    if (!file) return;
    setError(null);
    setInfo(null);
    try {
      const parsed = parseOwnCsv(await file.text());
      const y = yearFor(parsed.leap, year);
      const f = buildOwnFile(parsed, y);
      onLoaded(f, parsed);
      setInfo(
        `${parsed.prices.length.toLocaleString('en-US')} ${parsed.step === 'hourly' ? 'hourly' : 'quarter-hour'} rows read as ${y}.`
        + (parsed.step === 'hourly' ? ' Each hour is held flat across its four quarter hours.' : ''),
      );
    } catch (e) {
      setError(e instanceof OwnPricesError ? e.message : 'Could not read that file as text.');
    } finally {
      if (input.current) input.current.value = '';
    }
  }

  const template = () => {
    const t = templateRows(year);
    downloadCsv(`my-prices-template-${year}.csv`, t.headers, t.rows);
  };

  return (
    <div className={mine.block} role="group" aria-labelledby="own-title" data-testid="own-prices">
      <h2 id="own-title" className={classes.cardTitle}>Use my prices</h2>
      <p className={classes.hint}>
        Run the battery on a price curve of your own. One CSV: one price per row in $/MWh, with or without a header, as {ownRowsText()}.
        The first row is January 1 at 00:00 Central.
      </p>
      <div className={mine.file}>
        <label className={classes.label} htmlFor="own-file">CSV file</label>
        <input
          id="own-file" ref={input} type="file" accept=".csv,text/csv,text/plain"
          onChange={(e) => void pick(e.currentTarget.files?.[0])} data-testid="own-file"
        />
        <button type="button" className={classes.quiet} onClick={template} data-testid="own-template">Download a template</button>
      </div>
      {error && <p className={mine.err} role="alert" data-testid="own-error">{error}</p>}
      {info && <p className={mine.ok} role="status" data-testid="own-info">{info}</p>}
      {held && (
        <div className={classes.choices}>
          <button type="button" className={classes.choice} aria-pressed={active} onClick={onUse} data-testid="own-use">{active ? `Running on ${OWN_LABEL.toLowerCase()} (${ownYear()})` : `Run on ${OWN_LABEL.toLowerCase()} (${ownYear()})`}</button>
          <button type="button" className={classes.choice} onClick={() => { onClear(); setInfo(null); }} data-testid="own-clear">Clear</button>
        </div>
      )}
      <p className={classes.hint}>
        The day-ahead series is the hourly mean of your prices, so the day-ahead plan sees the same curve you uploaded. The file stays in
        this browser tab and is not in the address, so a link will not carry it and a reload forgets it.
      </p>
    </div>
  );
}
