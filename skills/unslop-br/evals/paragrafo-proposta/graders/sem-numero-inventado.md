---
type: regex
target: { source: file, path: paragrafo.txt }
pattern: '(?<![\d.,])(?!(?:37|12|2021)(?!\d|[.,]\d))\d+'
match: not_contains
---
