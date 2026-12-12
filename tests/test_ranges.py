"""model.ranges: the plan's test vector, the "not enough history" rules, determinism, and agreement of the two generators."""

import numpy as np

from model.ranges import mulberry32, month_block_range, stream

VECTOR = {
    2024: [3.1, 2.0, 4.5, 1.2, 6.0, 8.4, 12.5, 20.1, 9.0, 3.3, 2.2, 1.9],
    2025: [1.0, 6.5, 2.0, 0.8, 3.1, 4.4, 6.0, 9.9, 5.5, 2.0, 1.4, 1.1],
    2026: [2.2, 1.5, 3.0, 1.0, 2.6, 3.9, 7.1, 11.0, 4.2, 1.8, 0.9, None],
}


def test_first_three_draws_match_the_plan():
    r = mulberry32(20261212)
    assert [r(), r(), r()] == [0.1257056964095682, 0.9546357479412109, 0.7570076135452837]


def test_vector_stream_equals_the_reference_generator():
    r = mulberry32(20261212)
    ref = np.array([r() for _ in range(5000)])
    assert np.array_equal(stream(20261212, 5000), ref)
    r = mulberry32(7)
    assert np.array_equal(stream(7, 300), np.array([r() for _ in range(300)]))


def test_the_plan_test_vector():
    out = month_block_range(VECTOR)
    assert (out["p90"], out["p50"], out["p10"]) == (44.20, 52.30, 62.40)
    assert out["years"] == [2024, 2025, 2026]
    assert out["months"] == 35  # 36 month-years minus the incomplete December of 2026


def test_deterministic_and_accepts_text_year_keys():
    a = month_block_range(VECTOR)
    assert month_block_range({str(k): v for k, v in VECTOR.items()}) == a
    assert month_block_range(VECTOR) == a


def test_month_with_no_year_is_not_enough_history():
    v = {2025: [1.0] * 11 + [None]}
    assert month_block_range(v) is None


def test_fewer_than_six_months_with_two_years_is_not_enough_history():
    v = {2024: [1.0] * 12, 2025: [1.0] * 5 + [None] * 7}
    assert month_block_range(v) is None
    v[2025] = [1.0] * 6 + [None] * 6
    assert month_block_range(v) is not None


def test_a_single_year_has_no_range():
    assert month_block_range({2025: [1.0] * 12}) is None


def test_constant_months_give_a_flat_range():
    out = month_block_range({2024: [2.0] * 12, 2025: [2.0] * 12})
    assert (out["p90"], out["p50"], out["p10"]) == (24.0, 24.0, 24.0)
