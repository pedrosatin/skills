---
type: regex
target: { source: file, path: tcc.txt }
pattern: '^(?=[\s\S]*Lima e Souza,? \(?2020|[\s\S]*LIMA; SOUZA,? 2020)(?=[\s\S]*\b23\b)(?=[\s\S]*(?:\b3\b|tr[êe]s))'
flags: i
match: contains
---
