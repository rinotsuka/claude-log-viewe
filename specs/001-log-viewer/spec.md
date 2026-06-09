# Feature Specification: Claude Log Viewer

**Feature Branch**: `001-log-viewer`

**Created**: 2026-06-08

**Status**: Draft

**Input**: User description: A macOS desktop app that reads Claude Code's on-disk session
logs and renders them for debugging — primarily to see whether instructions, skills, and
agents fired, and secondarily to read the full context sent to the model.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - See at a glance what fired in a session (Priority: P1)

A developer debugging a Claude Code run opens the viewer, picks the project they were
working in, and the most-recently-active session is shown. Above the conversation they see
a summary that tells them, in one glance, which skills fired, which agents ran, how many
tool calls happened, what instructions were injected, and whether any hooks errored.

**Why this priority**: This is the core reason the tool exists — answering "did my
skill/agent/instruction/hook actually fire?" without scrolling through raw logs. It is the
minimum that delivers standalone value.

**Independent Test**: Open a known session that used a skill and a subagent; confirm the
summary lists the skill name with its turn count, the agent(s) with a run count, tool-call
counts, injected instruction types, and a hook-error count (zero or more) — all matching the
underlying log.

**Acceptance Scenarios**:

1. **Given** a session where a skill drove several turns, **When** the user opens it,
   **Then** the summary shows that skill's name and how many turns it drove.
2. **Given** a session that invoked subagents, **When** the user opens it, **Then** the
   summary shows the number of agent runs and lets the user reach them.
3. **Given** a session where one or more hooks failed, **When** the user opens it, **Then**
   the summary flags the hook errors distinctly (e.g. highlighted/red) with a count.
4. **Given** any summary item, **When** the user selects it, **Then** the timeline scrolls
   to that item's first occurrence.

---

### User Story 2 - Inspect the full content behind any firing (Priority: P1)

After spotting a firing in the summary or timeline, the developer expands it to read exactly
what happened: the model's reasoning, its text, the tool call and its arguments, the
injected instruction text, or the full transcript of a subagent.

**Why this priority**: Seeing _that_ something fired is only useful if the developer can
then see _what_ it contained. Together with Story 1 this forms the usable MVP.

**Independent Test**: Expand a skill firing, an injection, a tool call, and an agent run;
confirm each reveals its full underlying content, and that list-type injections expand to one
collapsible row per listed item.

**Acceptance Scenarios**:

1. **Given** a collapsed timeline, **When** the user expands an assistant turn, **Then** its
   reasoning, text, and tool calls become readable.
2. **Given** a skill-listing or agent-listing injection, **When** the user expands it,
   **Then** each listed skill/agent appears as its own collapsible row.
3. **Given** an agent run, **When** the user expands it, **Then** the subagent's full
   transcript is shown, loaded on demand.
4. **Given** a tool call whose result was stored in a separate file, **When** the user
   expands the result, **Then** the full result content is shown, loaded on demand.
5. **Given** an expanded timeline, **When** the user activates "collapse all", **Then** all
   accordions return to the collapsed overview state (and "expand all" does the inverse).

---

### User Story 3 - Watch a running session live (Priority: P2)

While Claude Code is actively running, the developer keeps the viewer open and watches new
firings and messages appear in near-real-time, so they can observe instruction/skill/agent
behavior as it happens.

**Why this priority**: Strongly desired (live following is the default), but the tool is
still valuable for after-the-fact inspection without it, so it ranks just below the core
read flows.

**Independent Test**: With live following on, append new entries to the active session file
and confirm they appear in the viewer without a manual reload, and that the active session is
auto-selected and marked.

**Acceptance Scenarios**:

1. **Given** live following is on (the default), **When** the active session receives new
   entries, **Then** the new firings/messages appear without manual reload.
2. **Given** a project is selected, **When** the viewer determines the most-recently-modified
   session, **Then** it auto-selects and marks that session as active.
3. **Given** the user manually selects a different session, **When** a newer session later
   becomes active, **Then** the viewer does NOT auto-jump away from the user's chosen session.
4. **Given** a project is selected, **When** a brand-new session file appears, **Then** it is
   added to the session list.

---

### User Story 4 - Find specific things and cut through noise (Priority: P2)

In a large session the developer narrows the timeline to just the categories they care about
(e.g. only skills and agents), keeps high-volume successful-hook noise collapsed by default,
and searches the loaded text to jump to a specific mention.

**Why this priority**: Sessions can be very large; without filtering and search the core
flows become hard to use at scale, but they still function for small sessions.

**Independent Test**: In a large session, toggle category filters and confirm only those
categories show; run a text search and confirm matches are reachable.

**Acceptance Scenarios**:

1. **Given** a session with many entries, **When** the user toggles category filters
   (skills, agents, instructions, hooks, tools, conversation), **Then** only the selected
   categories are shown.
2. **Given** a session with a high volume of successful hook events, **When** it is first
   opened, **Then** those successful-hook events are collapsed/hidden by default.
3. **Given** a search term, **When** the user searches, **Then** the viewer surfaces matches
   in the already-loaded main-log text and lets the user jump to them.

---

### User Story 5 - Point the viewer at a custom log location (Priority: P3)

A developer whose logs live somewhere other than the default location changes the log root in
settings, and the viewer reads from there instead.

**Why this priority**: Important for users with non-default setups, but most users will rely
on the default location, so it ranks last.

**Independent Test**: Change the log root to a different directory and confirm the project
list repopulates from the new location and persists across restarts.

**Acceptance Scenarios**:

1. **Given** the settings screen, **When** the user changes the log root to a valid
   directory, **Then** the project list repopulates from that directory.
2. **Given** changed settings (log root, live-follow default, theme, font size), **When** the
   app is restarted, **Then** those settings are preserved.

---

### Edge Cases

- **Session with no companion directory**: A session that has only a main log file and no
  `subagents/` or `tool-results/` directory must display normally (agents/spillover simply
  absent).
- **Very large session**: A session with on the order of tens of thousands of entries must
  remain scrollable and responsive.
- **Malformed or partial line**: A truncated final line (common while a session is being
  written live) must not crash the view; the rest of the session still renders.
- **Empty or unreadable log root**: An empty, missing, or permission-denied log root shows an
  informative empty/error state rather than failing silently.
- **Agent referenced but transcript missing**: A tool call references an agent whose
  transcript file is absent — the run is shown with its known metadata and a clear "transcript
  unavailable" indication.
- **Two similarly-named projects**: Older and newer encoded project paths that differ only
  slightly must remain distinguishable in the project selector.
- **Active session changes while following**: If the most-recently-active session changes
  while the user is on auto-follow (not a manual selection), the viewer may follow the new
  active session; if the user has manually selected, it must not.

## Requirements _(mandatory)_

### Functional Requirements

#### Navigation & selection

- **FR-001**: System MUST present a left-column menu containing a project selector, the list
  of sessions for the selected project, and an entry point to settings.
- **FR-002**: System MUST populate the project selector from the subdirectories of the log
  root, each representing one project.
- **FR-003**: System MUST list the sessions belonging to the selected project and visually
  mark the active session.
- **FR-004**: System MUST define the active session as the most-recently-modified session in
  the selected project, and auto-select it when no manual selection is in effect.
- **FR-005**: System MUST let the user manually select any session, which overrides
  auto-selection until the user opts back into following.

#### Summary (overview)

- **FR-006**: System MUST display, above the timeline, a summary of what ran in the session:
  skills fired, agents run, tool calls, instructions injected, and hooks.
- **FR-007**: System MUST show counts for each summary category (e.g. skill turn counts,
  agent run count, tool-call counts).
- **FR-008**: System MUST distinctly flag hook errors in the summary, separate from
  successful hooks.
- **FR-009**: System MUST allow selecting a summary item to navigate to its first occurrence
  in the timeline.

#### Timeline (firing view)

- **FR-010**: System MUST render the session as a single chronological column of collapsible
  (accordion) items.
- **FR-011**: System MUST treat skill firings, agent runs, instruction injections, and tool
  calls as first-class, individually-collapsible timeline items.
- **FR-012**: System MUST show ordinary user/assistant turns in their chronological position
  among the firings.
- **FR-013**: System MUST, on expanding an assistant turn, reveal its reasoning, text, and
  tool calls.
- **FR-014**: System MUST expand list-type injections (skill listing, agent listing,
  MCP-instruction listing, deferred-tools listing) into one collapsible row per listed item.
- **FR-015**: System MUST start with all accordions collapsed and provide expand-all /
  collapse-all controls.
- **FR-016**: System MUST identify, for each assistant turn, which skill (if any) drove it,
  using the log's skill-attribution signal.
- **FR-017**: System MUST reconstruct each agent run by linking the main-log agent tool call
  to its subagent transcript via the agent identifier, and present the transcript on expand.

#### Live following

- **FR-018**: System MUST, by default, live-follow the active session so newly-appended
  entries appear without a manual reload.
- **FR-019**: System MUST allow turning live following off and on.
- **FR-020**: System MUST detect newly-created session files in the selected project and add
  them to the session list while following.
- **FR-021**: System MUST NOT auto-jump away from a session the user has manually selected.

#### Filtering & search

- **FR-022**: System MUST provide category filters (skills, agents, instructions, hooks,
  tools, conversation) that control which categories are shown in the timeline.
- **FR-023**: System MUST collapse/hide high-volume successful-hook events by default.
- **FR-024**: System MUST provide full-text search over the already-loaded main-log text and
  let the user jump to matches. (Searching inside subagent transcripts is out of scope for
  v1.)

#### Content loading & performance

- **FR-025**: System MUST load subagent transcripts and externalized tool-result files lazily
  — only when their accordion is expanded.
- **FR-026**: System MUST remain responsive and scrollable for sessions on the order of tens
  of thousands of entries (rendering only what is needed for the visible portion).
- **FR-027**: System MUST tolerate a malformed or partial final log line without crashing the
  view.

#### Settings & persistence

- **FR-028**: System MUST let the user change the log root, defaulting to the standard Claude
  Code projects location.
- **FR-029**: System MUST let the user configure the default live-follow state, the theme
  (light/dark), and the font size.
- **FR-030**: System MUST persist all settings across application restarts.
- **FR-031**: System MUST show an informative empty/error state when the log root is empty,
  missing, or unreadable.

### Key Entities _(include if feature involves data)_

- **Log Root**: The directory holding all logged projects; defaults to the standard location
  and is user-overridable.
- **Project**: One subdirectory of the log root, identified by an encoded working-directory
  path; contains many sessions.
- **Session**: One Claude Code conversation, represented by a main log file plus an optional
  companion directory holding subagent transcripts and externalized tool results.
- **Active Session**: The most-recently-modified session in the selected project; the one the
  viewer auto-follows by default.
- **Entry**: One logged event in a session (user message, assistant message, injection, or a
  housekeeping record); entries form a tree via parent references.
- **Message**: A user or assistant entry whose content is a sequence of content blocks.
- **Content Block**: A piece of a message — reasoning, text, a tool call, or a tool result.
- **Injection**: Context the harness inserted (not user-typed), distinguished by kind,
  including skill listings, agent listings, instruction injections, and hook events.
- **Firing**: A debug-relevant occurrence the tool highlights — a skill activating, an agent
  running, an instruction being injected, or a hook executing.
- **Agent Run**: One subagent invocation, reconstructed by joining the main-log agent tool
  call to its separate subagent transcript via the agent identifier.
- **Tool Result Spillover**: A large tool result stored in a separate companion file rather
  than inline in the main log.
- **Settings**: User preferences — log root, default live-follow, theme, font size —
  persisted across restarts.

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001**: For a session that used skills, agents, and hooks, a user can identify every
  skill that fired, every agent that ran, and whether any hook errored, within 10 seconds of
  opening the session, without scrolling the raw timeline.
- **SC-002**: From any summary item, a user reaches the corresponding point in the timeline in
  a single action.
- **SC-003**: A user can go from "an agent ran" to reading that agent's full transcript in at
  most two actions (open the run, view the transcript).
- **SC-004**: Opening a session with on the order of tens of thousands of entries presents the
  summary and the initial timeline view within 3 seconds, and scrolling stays smooth.
- **SC-005**: With live following on, a newly-appended entry becomes visible in the viewer
  within 2 seconds of being written, without any manual action.
- **SC-006**: A user can restrict the timeline to a chosen set of categories and find a
  specific text mention via search without manually scanning the whole session.
- **SC-007**: After changing the log root and restarting the app, the viewer reads from the
  new location with no reconfiguration.
- **SC-008**: No session in the user's library causes the viewer to crash, including sessions
  with partial final lines, missing companion directories, or missing transcripts.

## Assumptions

- **Single-machine, single-user, macOS-only**: The tool runs on one developer's Mac reading
  that machine's local logs; multi-user, sync, and cross-platform support are out of scope.
- **Read-only**: The tool only reads logs; it never modifies, deletes, or writes back to log
  files.
- **Log format as observed today**: The on-disk log structure (main log file + companion
  `subagents/` and `tool-results/` directories; entry/content-block/injection shapes; the
  agent-identifier link between an agent tool call and its transcript) matches what was
  verified against real local logs; significant format changes by Claude Code would require
  updates.
- **"Recently modified" is a sufficient proxy for "active"**: The most-recently-modified
  session file adequately identifies the session currently being written.
- **Out of scope for v1**: Full-text search inside subagent transcripts; code-signing /
  notarization (an unsigned build with a first-launch security warning is acceptable);
  universal binaries; Windows/Linux support.
- **Default location**: When unset, the log root is the standard Claude Code projects
  directory under the user's home.
