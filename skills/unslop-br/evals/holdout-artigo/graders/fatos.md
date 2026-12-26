---
type: regex
target: { source: file, path: artigo.txt }
pattern: '^(?=[\s\S]*Costa,? \(?2019)(?=[\s\S]*38\s?%)(?=[\s\S]*(?:\b5\b|cinco))'
flags: i
match: contains
---
