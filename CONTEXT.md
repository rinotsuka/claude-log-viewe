# Claude Log Viewer

A macOS Electron app that reads Claude Code's on-disk session logs and renders them
for debugging — primarily to see whether instructions, skills, and agents fired, and
secondarily to read the full context that was sent to the model.

## Language

### Log domain (the data we read)

**Log Root**:
The directory holding all logged projects. Defaults to `~/.claude/projects/`, overridable
in settings.
_Avoid_: log folder, log path

**Project**:
One subdirectory of the Log Root, named after the URL-encoded absolute path of a working
directory (e.g. `-Users-foo-product-bar`). Contains many Sessions.
_Avoid_: workspace, repo

**Session**:
One Claude Code conversation. Represented on disk by a `<session-uuid>.jsonl` main log
file, optionally accompanied by a sibling `<session-uuid>/` directory holding companion
data (Subagent transcripts, spilled Tool Results).
_Avoid_: conversation file, chat, thread

**Entry**:
One line of a `.jsonl` file = one logged event. Has a `type`: `user`, `assistant`,
`attachment`, `file-history-snapshot`, `queue-operation`, `ai-title`, `last-prompt`.
Entries link via `parentUuid` into a tree.
_Avoid_: row, record, log line, message (a Message is one kind of Entry)

**Message**:
A `user` or `assistant` Entry carrying a `message` payload, whose `content` is a list of
Content Blocks.
_Avoid_: turn

**Content Block**:
One element of a Message's content: `text`, `thinking`, `tool_use`, or `tool_result`.
_Avoid_: part, segment

**Injection**:
An `attachment` Entry — context the harness inserted into the conversation rather than the
user typing it. The `attachment.type` distinguishes kinds, including the ones this tool
exists to surface: `skill_listing`, `agent_listing_delta`, `mcp_instructions_delta`,
`nested_memory` (CLAUDE.md/instructions), `dynamic_skill`, plus `hook_success` /
`hook_non_blocking_error` / `hook_blocking_error`, `todo_reminder`, etc.
_Avoid_: attachment (use Injection in prose; "attachment" is the raw field name)

**Skill Attribution**:
The `attributionSkill` field on an assistant Entry naming the Skill that drove that turn
(e.g. `grill-with-docs`). The primary signal for "did a skill fire?".
_Avoid_: skill tag

**Subagent Transcript**:
A standalone `subagents/agent-<agentId>.jsonl` file inside a Session's companion directory,
holding one subagent's full transcript (same Entry schema plus an `agentId` field). The
primary signal for "did an agent run?" — note these do NOT appear inline in the main log.
_Avoid_: sidechain file, child session

**Agent Run**:
One subagent invocation, reconstructed by joining two halves: the `Agent` tool*use in the
main log (carrying `subagent_type`, `description`, `prompt`) and its matching Subagent
Transcript. The join key is the **`agentId`**, which is embedded in the Agent tool_use's
tool_result and also names the transcript file — a verified exact 1:1 link.
\_Avoid*: agent call, task, sidechain

**Tool Result Spillover**:
A `tool-results/<tool-use-id>.txt` file in a Session's companion directory holding a large
tool result that was externalized out of the main log.
_Avoid_: tool output file

### Tool domain (what we build)

**Active Session**:
The most-recently-modified `.jsonl` Session in the selected Project — the one Claude Code
is presumably writing to right now. The tool auto-selects and live-tails it by default, and
marks it in the Session list. A manual Session selection overrides this auto-follow.
_Avoid_: current session, running session

**Firing**:
A debug-relevant event the tool highlights: a Skill activating, an Agent running, an
instruction/MCP-instruction being injected, or a hook executing.
_Avoid_: activation, trigger event

**Firing Timeline**:
The main view — a single chronological column of nested accordions for one Session. The
top-level accordion units are the things that fired/ran (Skills, Agents, Injections, tool
calls); ordinary user/assistant turns appear between them. Reading full content (the
secondary goal) is done by expanding an accordion. List-type Injections (skill*listing,
agent_listing, mcp_instructions, deferred_tools) expand to one collapsible row per item.
\_Avoid*: event log, activity feed

**Session Summary**:
A panel above the Firing Timeline giving the at-a-glance "what ran" overview for the
Session: count-bearing chips for Skills fired, Agents run, Tool calls, Instructions
injected, and Hooks (with errors flagged). Each chip jumps to its first occurrence in the
Timeline.
_Avoid_: header, overview bar
