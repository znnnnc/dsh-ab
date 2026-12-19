### dsh-ab · A/B result: `no-spec` vs `with-spec`

| variant | pass | avg ms | tokens in/out | est. cost |
| --- | --- | --- | --- | --- |
| `no-spec` | 0/1 (0%) | 18136 | 199/158 (cache 9472) | 0.0014 CNY |
| `with-spec` | 1/1 (100%) | 25191 | 240/94 (cache 12288) | 0.0009 CNY |

| task | `no-spec` | `with-spec` | change |
| --- | --- | --- | --- |
| `csv-parser` | 0/1 | 1/1 | improved |

**RESULT: candidate wins (+100 pts)**

> 统计提示：trials=1（每道题仅跑 1 次） → 样本不足，无法判断差异是否稳定；建议 trials ≥ 3 且多道题。
