---
type: regex
target: { source: file, path: relatorio.txt }
pattern: '^(?=[\s\S]*\b14\b)(?=[\s\S]*\b20\b)(?=[\s\S]*SRE)'
match: contains
---
