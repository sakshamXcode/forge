# The interview notes Forge can read

The pages **Resume**, **Interview** and **Commits** work with your own notes. Drop the files on the Resume page. They are stored in `state/resume/`, which git ignores,
so they are never committed or published. Any of the four files may be missing; only the question bank is needed for the practice.

| File | What it is | Stored as |
| --- | --- | --- |
| `.md` | the question bank: every resume line with its story and its questions | `bank.md` |
| `.html` | the working behind every number on the resume | `workings.html` |
| `.docx` | the resume, shown line by line | `resume.docx` |
| `.pdf` | the resume to look at and print | `resume.pdf` |

You can ask any AI assistant to write the question bank from your resume and your code. Give it this page as the format, and ask it to keep to what it can prove.

## The question bank
````markdown
<!-- resume-version: v3 -->
# Interview question bank
Updated 5 March 2026

## Contents
- **A. Shop work:** A1 Search, A2 Reports

## The whole system in one page
How the parts fit together. Shown under Resume, Big picture.

## Wordings to handle with care
| Wording on the resume | What stands behind it | Say it like this |
| --- | --- | --- |
| "cut search time by 60%" (A1) | Measured on one machine | "about 60% on my test data" |

Old claims. **Do not say them:** "10x faster", "used by thousands".

# A. Shop work

## A1. Product search
> Rebuilt the product search with a cached index, cutting search time by 60%.

### In one minute
"The search was slow because every request read the whole table. I ..."

### Background for a beginner
### How it works
### Build it yourself
### Where it was in the code
### Why it was built this way
### What went wrong
### Numbers
### My part
### Honest limits

### Interview questions
#### Warm-up
**Q:** What was slow about the old search?
**A:** Every request read the whole table.
**Follow-up:** How did you find out? I measured the query with EXPLAIN.
#### Deep
**Q:** When is the cache out of date?
**A:** For at most a minute, because ...
#### Attack
**Q:** Where does the 60% come from?
**A:** From 50 searches before and after, on my own machine.

### Teach-me checks
1. "Explain the cached index." Must include: what is stored; when it is renewed; what happens when it is empty.

## Glossary
- **Index:** a list that finds rows without reading all of them.
````

- A story is a level-2 heading that starts with a letter, a number and a full stop: `## A1. Title`. The quoted text (`>`) under it is the resume line. It has to match the line in the
  `.docx` nearly word for word, because that is how a line finds its story.
- Every part is optional. Its heading has to begin with the words above; the rest of the heading is free. Other level-3 headings are shown as they are.
- A question is `**Q:**`, then `**A:**` (or `**Guidance:**`), then any number of `**Follow-up:**`. The level is the last `Warm-up`, `Deep` or `Attack` above it, as a heading or in bold.
- A section with many topics, for example your skills, has level-4 headings under one level-3 heading, each with its own questions. With more than two topics they appear under **Skills**.
- Python in a fenced block gets a **Run** button.
- A question keeps its marks as long as its wording stays the same, so you can correct answers freely.

## The number workings
One `<section id="...">` per number, with `<h3>` (the title), `<p class="s">` (the resume line it belongs to, in quotation marks), then the explanation. After
`<h4>If asked</h4>` every `<b>question</b>` followed by its answer is practised under **Attack my numbers**.

## Commits
`commits.repos` in `state/config.json` lists the repositories to follow besides your project and Forge itself:
```json
{ "commits": { "author": "", "repos": [{ "path": "C:\\code\\shop", "name": "Shop", "story": "A1" }] } }
```
`story` connects a repository to a resume line. `author` is the name git shows on your commits; empty means your first name from the setup.
