---
name: Source changed
about: Opened by the weekly source check when a cited page changes.
title: "Source changed: "
labels: [source-changed]
---

**Source id:**
**URL:**
**What changed:** (GOV.UK public_updated_at, or the page text hash)

**Facts that cite this source:**

**Pages that cite this source:**

## To do

- [ ] Open the source and compare it with each fact and statement that cites it
- [ ] Update `data/facts.yaml` and `data/sources.yaml` (`last_checked`, `page_updated`)
- [ ] Add a changelog entry if a fact changed
- [ ] Open a pull request; the owner merges anything touching legal or money facts
