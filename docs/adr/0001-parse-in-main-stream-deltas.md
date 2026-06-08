# Parse logs in the main process and stream deltas to the renderer

A Session can hold ~19,000 Entries, tool results spill into separate `.txt` files, and
subagent transcripts live in separate `.jsonl` files; the app also live-tails the open
Session by default. We decided the **main process** owns all filesystem reads and JSONL
parsing and sends structured data to the renderer over IPC — the renderer keeps
`contextIsolation` on / `nodeIntegration` off and never touches `fs`. Live-tailing reads
only the newly-appended bytes and pushes **delta Entries** rather than re-parsing the
whole file. Tool Result Spillover and Subagent Transcripts are **lazy-loaded** — read only
when their accordion is expanded — and the Timeline is **virtual-scrolled** so only visible
rows render.

We rejected reading files directly from the renderer (`nodeIntegration: true`): it breaks
Electron's security model and synchronous parse of a 19k-line file would freeze the UI
thread. The cost of this choice is more IPC plumbing and a delta protocol, accepted because
it is the only shape that stays responsive at this scale and keeps live-tailing cheap.
