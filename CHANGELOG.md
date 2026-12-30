# Changelog

## [1.6.7] - 2026-12-30

- **Removed obsolete AgenticBTC integration from the Chinese Accounts Payable Agent** ([#57](https://github.com/MichengAI/dsh-agency-agents/issues/57), thanks @BlueGene89):
  - **Vendor-agnostic payment guidance**: Removed the deprecated AgenticBTC installation command, API key setup, vendor-specific payment calls, and external links from the Chinese Accounts Payable Agent persona, aligning it with generic `payments.*` examples, pre-payment vendor and spend-limit checks, and per-currency completed payment summaries;
  - **English parity**: Updated the English persona with the latest upstream validation and reporting improvements so both languages match.
- **Expanded and updated the bundled expert library to 335 specialists**:
  - **4 new engineering experts (bilingual)**: Added **Electrical Engineer**, **FEA & Abaqus Engineer**, **Embedded Algorithm Engineer**, and **Embedded Application Engineer** in both English and Chinese;
  - **Refreshed personas across both languages**: Synced latest updates from both upstream catalogs and refreshed Chinese personas for **Customer Service**, **Sales Outreach**, **Bilibili Content Strategist**, and **China Network Engineer** so each role matches its name and description;
  - **Updated counts and attribution**: Updated expert counts and division summaries across multilingual READMEs and synced upstream license attribution.

## [1.6.6] - 2026-12-29

- **Added compatibility with DeepSeek Harness `0.4.0-rc.2`**:
  - **Ready after host upgrades**: Expert summoning, expert teams, the composer `@` picker, the dedicated sidebar panel, task suggestions dock, and native plugin settings all work on DeepSeek Harness `0.4.0-rc.2` while preserving compatibility back to `0.2.2-rc.2`.
  - **Settings preserved and docs updated**: Enabled experts, custom experts, expert teams, and native plugin settings carry over unchanged. Multilingual READMEs and the verified compatibility matrix are updated through `0.4.0-rc.2`.

## [1.6.5] - 2026-12-27

- **Added compatibility with DeepSeek Harness `0.4.0-rc.1`**:
  - **Ready after host upgrades**: Expert summoning, expert teams, the composer `@` picker, the dedicated sidebar panel, task suggestions dock, and native plugin settings all work on DeepSeek Harness `0.4.0-rc.1` while preserving compatibility back to `0.2.2-rc.2`.
  - **Settings preserved and docs updated**: Enabled experts, custom experts, expert teams, and native plugin settings carry over unchanged. Multilingual READMEs and the verified compatibility matrix are updated through `0.4.0-rc.1`.

## [1.6.4] - 2026-12-26

- **Added compatibility with DeepSeek Harness `0.4.0-alpha.2`**:
  - **Ready after host upgrades**: Expert summoning, expert teams, the composer `@` picker, the dedicated sidebar panel, and native plugin settings all work on DeepSeek Harness `0.4.0-alpha.2` while preserving compatibility back to `0.2.2-rc.2`.
  - **Settings preserved and docs updated**: Enabled experts, custom experts, expert teams, and native plugin settings carry over unchanged. Multilingual READMEs and the verified compatibility matrix are updated through `0.4.0-alpha.2`.

## [1.6.3] - 2026-12-24

- **Added compatibility with DeepSeek Harness `0.4.0-alpha.1` and `0.3.0-rc.5`**:
  - **Ready after host upgrades**: Expert summoning, expert teams, the composer quick picker, and native plugin settings all work on DeepSeek Harness `0.4.0-alpha.1` and `0.3.0-rc.5` while preserving compatibility back to `0.2.2-rc.2`. The supported host range now extends to before `0.5.0` and accepts both React 18 and React 19 environments.
  - **Consistent model inheritance and tool visibility**: Delegated experts continue to follow the active conversation route or host default subagent model after host upgrades, and tool availability cues stay accurate under both programmatic tool mode and restricted conversation presets.
  - **Settings preserved and docs updated**: Enabled experts, custom experts, expert teams, and native plugin settings carry over unchanged. Multilingual READMEs and the verified compatibility matrix are updated to match.

## [1.6.2] - 2026-12-22

- **Fixed sent expert team references displaying as raw tags** ([#55](https://github.com/MichengAI/dsh-agency-agents/issues/55), thanks @DingLiPlus):
  - **Readable chips in sent messages**: Expert team references inserted from the composer or suggestion cards now render as native host reference chips (for example, `Expert teams · Technical Review Team`) in sent user messages and queue previews instead of raw `<agency-team id="..." />` tags, including after page reloads;
  - **Live updates and intact team recognition**: Message content sent to the model and stored in session history remains unchanged so team routing and cross-locale matching keep working as before; chip labels update live when switching host language or renaming a team, and loading or deleted custom teams fall back to the generic `Expert teams` label;
  - **Safe handling of plain text**: Only valid built-in and custom expert team tags are rendered as chips, while malformed or unknown tags stay untouched as plain text.

## [1.6.1] - 2026-12-19

- **More reliable cancellation and cleanup when summoning experts** ([#54](https://github.com/MichengAI/dsh-agency-agents/pull/54), thanks @zeki520):
  - **Stop queued work and wait for active cleanup**: Cancelling a parallel expert batch no longer starts remaining queued experts and waits for active experts to finish cleaning up before reporting cancellation;
  - **Clearer error reporting**: When both execution and cleanup fail, the original execution error is preserved; when cleanup fails after an otherwise successful run, that failure is now surfaced instead of being hidden;
  - **Pre-cancelled request handling**: Requests already cancelled before running clean up promptly and report cancellation without spurious secondary errors.
- **Earlier rejection of oversized inputs and clearer build identity**:
  - **Faster oversized-list rejection**: Upgraded the validation dependency to a compatible release so lists exceeding size limits are rejected before validating individual items;
  - **Fixed build version metadata**: Built artifacts retain the version they were compiled from even if runtime package metadata changes.

## [1.6.0] - 2026-12-18

- **Follow Host "Default Subagent model" settings** ([#52](https://github.com/MichengAI/dsh-agency-agents/issues/52), [#53](https://github.com/MichengAI/dsh-agency-agents/issues/53)):
  - **Default routing without per-call prompts**: When summoning a single expert, running parallel experts, or dispatching an expert team from a higher-tier main conversation without naming a model in chat, experts now use the route selected under **Settings → Plugins → Subagent → Default Subagent model** (applied independently of **Allow agents to choose models for Subagents**) with that model's default reasoning effort instead of inheriting the main conversation's higher-cost route;
  - **Explicit overrides & backward compatibility**: Explicitly naming a model for an expert batch or individual team member still takes precedence within the allowed model list; when **Default Subagent model** is kept on **Same as parent agent** or on older hosts without that setting, experts continue to inherit the current conversation model;
  - **Compatibility note**: Setting a **Default Subagent model** requires a subagent `provider` that supports per-call model options; switch it back to **Same as parent agent** when using a backend without that capability.

## [1.5.0] - 2026-12-17

- **Native DSH configuration for entry placement and task suggestions**:
  - **Unified settings management**: Entry placement (`entryLocation`, defaulting to `both`) and task expert suggestions (`composerRecommend`, defaulting to `false`) now use DSH native plugin configuration (`Plugins → Agency Agents`) and persist directly to your active profile configuration; legacy `agency-settings.json` files and standalone settings HTTP endpoints are removed without automatic migration of the legacy file.
- **Verified compatibility with DeepSeek Harness `0.3.0-rc.4`**:
  - **Latest host verified**: Expert summoning, expert teams, the composer quick picker, and saved native settings all work normally on DeepSeek Harness `0.3.0-rc.4`, preserving compatibility from `0.2.2-rc.2` up to before `0.4.0`.
  - **Support matrix and documentation updated**: The verified host matrix now covers `0.2.2-rc.2`, `0.2.2-rc.5`, `0.3.0-rc.1`, `0.3.0-rc.2`, `0.3.0-rc.3`, and `0.3.0-rc.4`, with multi-language README compatibility notes updated to match.

## [1.4.9] - 2026-12-16

- **Adapted and verified compatibility with DeepSeek Harness `0.3.0-rc.3`**:
  - **Cleaner behavior in restricted host presets**: under restricted conversation presets such as `chat` on DeepSeek Harness `0.3.0-rc.3`, unavailable expert summoning and team collaboration guidance sections are hidden automatically, and side or delegated sessions remain isolated from unintended expert injection;
  - **Latest host verified**: expert summoning, expert teams, the composer quick picker, and saved settings all work normally on DeepSeek Harness `0.3.0-rc.3`, with backward compatibility preserved from `0.2.2-rc.2` up to before `0.4.0`;
  - **Support matrix and documentation updated**: the verified host matrix now covers `0.2.2-rc.2`, `0.2.2-rc.5`, `0.3.0-rc.1`, `0.3.0-rc.2`, and `0.3.0-rc.3`, with multi-language README compatibility notes updated to match.

## [1.4.8] - 2026-12-15

- **Verified compatibility with DeepSeek Harness `0.3.0-rc.2`**:
  - **Latest host verified**: expert summoning, expert teams, the composer quick picker, and saved settings all work normally on DeepSeek Harness `0.3.0-rc.2`, with backward compatibility preserved from `0.2.2-rc.2` up to before `0.4.0`;
  - **Support matrix streamlined**: the verified host matrix now covers `0.2.2-rc.2`, `0.2.2-rc.5`, `0.3.0-rc.1`, and `0.3.0-rc.2`, dropping intermediate alpha builds, with multi-language README compatibility notes updated to match.

## [1.4.7] - 2026-12-13

- **Verification baseline moved to DeepSeek Harness `0.3.0-rc.1`**:
  - **Supported host range unchanged**: every host from `0.2.2-rc.2` upward keeps working exactly as before, and the accepted range still ends just before the `0.4.0` generation;
  - **Support matrix trimmed to milestone hosts**: compatibility is now verified on `0.2.2-rc.2`, `0.2.2-rc.5`, `0.2.3-alpha.4`, and `0.3.0-rc.1`; the intermediate alpha releases in between are no longer verified separately;
  - **No behavior changes**: expert summoning, expert teams, the composer quick picker, and your saved settings are untouched.

## [1.4.6] - 2026-12-12

- **Support for the DeepSeek Harness `0.3.0` generation**:
  - **Keeps working after upgrading the host**: Summoning experts, running expert teams, the composer quick picker, and the settings panel all work on DeepSeek Harness `0.3.0-alpha.1` and `0.3.0-rc.1`, and every host from `0.2.2-rc.2` upward is still supported. The accepted host range now extends to just before the `0.4.0` generation, which stays blocked until it is verified;
  - **Your settings are preserved**: experts and expert teams you have enabled carry over unchanged, so nothing has to be re-entered;
  - **Support matrix & documentation**: the host matrix now verifies `0.2.2-rc.2`, `0.2.2-rc.5`, `0.2.3-alpha.4`, `0.3.0-alpha.1`, and `0.3.0-rc.1`, and the multi-language READMEs list the same milestone hosts.

## [1.4.5] - 2026-12-08

- **Fixed Expert Roster and UI Shell Displaying Chinese in Non-Chinese Host Locales** ([#51](https://github.com/MichengAI/dsh-agency-agents/issues/51)):
  - **English Fallback for Built-in Experts**: Across non-Chinese host languages (English, Japanese, Spanish, French, German, Russian, and Portuguese), all 331 built-in expert names, descriptions, and prompts now fall back to English instead of Chinese, with missing English description metadata filled in;
  - **Full 8-Locale UI Localization**: Localized settings navigation labels, Experts/Teams library tabs, all 22 division filter options and badges, smart task suggestion bar labels and reasons, `@` mention menu group headings, and modal close controls across all eight supported languages (`zh`, `en`, `ja`, `es`, `fr`, `de`, `ru`, `pt`);
  - **Locale Terminology Refinements**: Fixed the Spanish Paid Media category label (`Publicidad de pago`) and unified Brazilian Portuguese team terminology (`Equipe` / `Equipes de especialistas`).

## [1.4.4] - 2026-12-07

- **Verified Compatibility with DeepSeek Harness `0.2.3-alpha.4`**:
  - **Full Host Compatibility**: Verified expert summoning, custom experts, expert teams, composer quick picker, and settings management on DeepSeek Harness `0.2.3-alpha.4` while preserving full backward compatibility down to `0.2.2-rc.2`;
  - **Support Matrix & Documentation**: Updated the host compatibility matrix, development dependencies, and multi-language README compatibility notes to cover `0.2.3-alpha.4`.

## [1.4.3] - 2026-12-03

- **Fixed Expert Popover Misalignment and List Scrolling Under Mobile Soft Keyboards** ([#48](https://github.com/MichengAI/dsh-agency-agents/issues/48)):
  - **Anchored Above Trigger Within the Visible Area**: On mobile browsers such as iPhone Safari, when focusing the search box opens the soft keyboard or lifts the composer bar, the Experts popover now recalibrates its placement and clamps its height to remain cleanly anchored above the Experts button inside the visible area above the keyboard instead of drifting off-screen or hiding behind it;
  - **Scrollable Lists in Compressed Popups**: When available popup height is reduced by the soft keyboard, both the **Experts** list and the compact **Teams** list keep the mode tabs and search field fixed at the top while shrinking and scrolling the list region vertically so all matching entries remain reachable.

## [1.4.2] - 2026-12-02

- **Compact Expert Picker Button on Narrow Composer Rows** ([#48](https://github.com/MichengAI/dsh-agency-agents/issues/48)):
  - **Adaptive Icon-Only Mode**: In narrow composer layouts (such as mobile portrait views), the Experts picker button automatically collapses its text label to show only the icon and dropdown chevron while keeping its tooltip and accessible name, avoiding crowding with permission, model, or voice controls and restoring the full label whenever width permits.

## [1.4.1] - 2026-11-29

- **Full Compatibility with DeepSeek Harness `0.2.3-alpha.3`**:
  - **Model Selection & Prompt Guidance Continuity**: Adapted expert and expert-team model selection, route discovery hints, and team collaboration checks to run reliably on DeepSeek Harness `0.2.3-alpha.3` (including PTC and step-scoped tool modes) while preserving full backward compatibility down to `0.2.2-rc.2`;
  - **Diagnostic Resilience**: Unexpected host tool-lookup failures now log a deduplicated warning per session instead of failing silently or flooding logs;
  - **Support Matrix & Documentation**: Aligned development dependencies, CI host compatibility matrix, and multi-language README compatibility notes to cover `0.2.3-alpha.3`.

## [1.4.0] - 2026-11-27

- **Per-Task Model & Reasoning Selection for Experts and Teams via Natural Language** ([#47](https://github.com/MichengAI/dsh-agency-agents/issues/47)):
  - **Just Ask in Chat**: When summoning an expert, multiple experts, or an expert team, simply state the model or reasoning effort you want in plain language (for example, asking a reviewer to run with a lighter model or lower reasoning effort). When omitted, experts continue to inherit the current conversation's model.
  - **Flexible Batch & Team Overrides**: When calling multiple experts or a team together, you can set a default model for the whole group while assigning a different model or reasoning effort to specific experts or team members.
  - **Respects Host Allowlists & Clear Feedback**: Only models enabled under **Settings → Plugins → Subagent** are permitted. If subagent model selection is disabled or the requested model is not allowed, the request stops immediately with a clear message instead of silently falling back. Reusing an already active native teammate in the same conversation keeps its initial model and notes this in the result.
  - **Prerequisite**: Make sure subagent model selection is enabled and allowed models are checked under **Settings → Plugins → Subagent** (some minimal or custom setups keep this off by default).

## [1.3.2] - 2026-11-24

- **Full Compatibility with DeepSeek Harness `0.2.3-alpha.2`**:
  - **Enhanced Host Compatibility & Stability**: Fully verified and adapted for DSH `0.2.3-alpha.2`, ensuring single expert summoning, multi-agent team collaboration, and settings panels operate reliably on the latest host release;
  - **Interface & Multi-Language State Sync**: Improved client-side language preference detection, ensuring UI elements immediately synchronize and refresh when switching host languages;
  - **Support Matrix & Dependency Updates**: Aligned documentation support matrices, development dependencies, and test suites with the latest host specifications.

## [1.3.1] - 2026-11-21

- **Multi-Language Creation Workflow:** Added complete localization for expert and expert team creation workflows in English, Portuguese, and Spanish, alongside Chinese. In-chat Markdown draft previews, interactive Ask confirmation cards, and field validation notices now adapt seamlessly to the host language while keeping confirmation strictly bound to the active draft and preserving user-authored content ([#45](https://github.com/MichengAI/dsh-agency-agents/issues/45), [#46](https://github.com/MichengAI/dsh-agency-agents/pull/46)).

## [1.3.0] - 2026-11-19

- **Full Compatibility with DeepSeek Harness `0.2.2-rc.5`**:
  - **Host Version Matrix Convergence (Breaking Change)**: Tightened supported host versions to `>=0.2.2-rc.2 <0.3.0-0`. Older host versions (`<0.2.2-rc.2`) are no longer supported; please ensure the host is updated to the latest release candidate;
  - **Native Expert Team Collaboration Efficiency**: Refined expert team dispatch and task synchronization, preventing redundant persona injections during teammate startup and resumption, significantly saving context token budget;
  - **Enhanced Multi-Agent Execution**: Fully aligned with the host's latest multi-agent dispatch mechanisms, improving responsiveness and stability for single expert summoning and multi-expert team delegations;
  - **Dependencies & Test Matrix Update**: Upgraded all development dependencies and type definitions to `@deepseek-ai/dsh-*@0.2.2-rc.5`, fully covering compatibility tests against the latest host releases.

## [1.2.34] - 2026-11-14

- **Improve plugin coexistence stability**: Fixed an issue during activation that could prevent other third-party extensions from mounting and providing services correctly ([#40](https://github.com/MichengAI/dsh-agency-agents/issues/40)).

## [1.2.33] - 2026-11-14

- Verified against the DSH `0.2.2` release candidates (`0.2.2-rc.1` through `0.2.2-rc.3`); the host matrix now covers this generation.

## [1.2.32] - 2026-11-14

- **Configurable Brief Character Limit & Default Limit Raised**:
  - **Raised Default Brief Budget**: Increased the default character limit for single expert tasks (`summon_expert` and `summon_experts`) from 2000 to 3000, providing generous headroom for complex delegations with extensive goals, constraints, file paths, and acceptance criteria;
  - **Customizable Task Budget**: Added `summonTaskMaxChars` to plugin configuration, allowing users to customize the character budget (clamped to a safe `200–4000` range) with tool descriptions and validation fully synchronized;
  - **Resolved Validation Guard Inconsistency**: Resolved an issue where modifying the character budget constant in bundle builds resulted in a mismatch between the advertised tool description and the active validation guard ([#39](https://github.com/MichengAI/dsh-agency-agents/issues/39)).
- **Compatibility & Dependency Updates**:
  - Fully verified and adapted for the latest official DeepSeek Harness `0.2.2-rc.3` release; upgraded all development dependencies;
  - Updated compatibility badges and verified version ranges across all 8 language manuals.

## [1.2.31] - 2026-11-13

- **Unified settings header card**: wrapped the header in a bordered card container matching the modern ecosystem design.
- **Standardized typography**: increased title size to 24px bold and added localized descriptions across all 8 languages for roster management and summon instructions.
- **Native button and icon styling**: updated the issue feedback action to use the host's native pen icon and outline button styling.

## [1.2.29] - 2026-11-12

- **Full Compatibility with DeepSeek Harness `0.2.2-rc.2`**:
  - **Expert Summoning & Multi-Agent Execution**: Seamlessly integrated with the host's latest agent scheduling mechanism, ensuring single expert summoning, multi-expert parallel execution, and background operations run smoothly on the latest DSH release;
  - **Native Expert Team Collaboration**: Integrated with the host's built-in team collaboration and shared task board, supporting seamless task dispatch and findings synchronization across expert teammates;
  - **Task Board Cleanup Reliability**: Refined the cleanup process when team dispatch is cancelled or interrupted, ensuring pending unstarted tasks are reliably removed without leaving abandoned task records on the board;
  - **Expert Team Member Role Continuity**: Ensures expert teammates consistently receive and follow their specialized role instructions and responsibilities when reusing existing idle members or resuming previous runs.

## [1.2.27] - 2026-11-09

- **Full Support for All 8 Official DeepSeek Harness Languages**:
  - Seamlessly integrated with the official localization architecture, providing full native translations for Chinese, English, Japanese, Spanish, French, German, Russian, and Portuguese (`zh`, `en`, `ja`, `es`, `fr`, `de`, `ru`, `pt`). All interface controls, settings panels, custom editor forms, batch action dialogs, and team management views adapt immediately when switching languages;
  - Comprehensive documentation provided across all 8 languages with click-to-switch navigation bars.
- **Interface & Mobile Presentation Refinements**:
  - **Mobile and drawer sidebar icon presentation**: Resolved an issue where sidebar navigation icons could render incorrectly when opening the sidebar drawer on mobile viewports, ensuring reliable visual presentation across all device sizes;
  - **Streamlined settings workbench**: Refined the settings interface by removing obsolete update toggles and entry buttons for a cleaner, focused experience.

## [1.2.26] - 2026-11-04

### Compatibility & Dependencies

- Align with official DSH `0.2.2-rc.1` release; upgrade development dependencies to `0.2.2-rc.1`.
- Clean up obsolete alpha versions from the host compatibility matrix; support all `0.2.x` RC hosts (`0.2.0-rc.1` through `0.2.2-rc.1`).
- Update documentation badges and verified build ranges.


[简体中文](CHANGELOG.zh-CN.md)

This file records features and upgrade boundaries. npm and GitHub Releases remain the publication source of truth.

## 1.2.25 - 2026-11-04

- **Fix settings navigation icon and expert settings panel presentation across host versions**:
  - **Settings navigation icon presentation**: Eliminates an issue where the specialized expert icon in the settings navigation sidebar could fall back to a generic gear icon on certain client host versions, ensuring the dedicated icon displays consistently and accurately across all environments;
  - **Cross-host settings panel reliability**: Enhances entry registration across host versions so the expert settings section and navigation entries load and unmount smoothly without missing panels or visual regressions.

## 1.2.23 - 2026-11-03

- **Improve expert discovery menu overlay presentation and viewport positioning in composer toolbar**:
  - **Docked scrolling and container clipping prevention**: Enhanced the overlay layering and anchoring of the expert menu spawned from the composer toolbar. During active conversation scrolling and docked composer states, the menu floats cleanly above surrounding containers without getting clipped or obscured;
  - **Adaptive viewport height & boundary clamping**: Dynamically measures available viewport space relative to the trigger button, automatically calculating optimal max-height and scrolling bounds to prevent overflow on compact or short screens;
  - **Accessible focus management and accurate restoration**: Ensures the search box receives immediate input focus upon opening; pressing `Escape` cleanly closes the menu and accurately returns focus to the trigger button, while clicking outside dismisses without stealing target focus.

## 1.2.22 - 2026-11-03

- **Fix expert subagent and native team lifecycle reliability and delegation boundaries** (Issue #35):
  - **Subagent cold resume and restart state recovery**: Resolves an issue where expert subagents lost their specialized persona and tool restrictions after long conversation resumes or desktop application restarts. Restored subagents now retain their designated roles and tool restrictions seamlessly;
  - **Native expert team creation reliability**: Resolves a blocker in Agent Team environments where summoning an expert team failed during member initialization due to a tool permission validation error;
  - **Anti-recursion delegation enforcement**: Hardens collaboration boundaries so expert members and subagents cannot recursively spawn additional experts or expand teams. Workload gaps are cleanly redirected back to the lead coordinator to prevent uncontrolled cascade runs and resource bloat.

## 1.2.21 - 2026-11-01

- **Improve settings responsive layout and eliminate overflow in mobile / narrow sidebars**:
  - **Segmented tab overflow protection**: Enforced `nowrap` and ellipsis constraints on tab buttons, hiding redundant enabled labels on narrow screens to prevent Chinese characters from breaking across lines and overflowing borders;
  - **Single-row compact filter alignment**: Eliminated multi-line stacking of filter dropdowns on narrow viewports by introducing a balanced single-row grid (`repeat(3, minmax(0, 1fr))` for experts, `repeat(2, minmax(0, 1fr))` for teams) with refined padding to prevent truncation;
  - **Above-the-fold density reclamation**: Reduced vertical header consumption by over 50%, enabling 2.5 full cards visible above the fold on 375px viewports.

## 1.2.20 - 2026-10-30

- **Fix unthrottled client draft polling and eliminate origin connection exhaustion** (Issue #34):
  - **Zero-Polling ASK Confirmation Architecture**: Replaced the continuous 1s `setInterval` polling on `getLatestProposal` with precise host ASK confirmation card tracking. The plugin now operates with zero background HTTP requests during normal usage;
  - **Accurate Action Triggering**: Synchronized selection tracking with explicit primary submit button clicks and Enter key submissions within confirmed question cards (`isAskConfirmSubmitAction`), filtering out auxiliary controls (description toggles, cancel, skip, minimize);
  - **Guaranteed Timeout Abort**: Wrapped RPC requests with `withTimeout` (`Promise.race`) hard timeout (5s) to guarantee lock release and eliminate `activeFetchInFlight` permanent deadlocks;
  - **Descriptor Compatibility**: Declared `acceptsUndefined: true` on `sessionId` in Remote descriptors, resolving gateway strict argument validation errors when active sessions are absent.

## 1.2.19 - 2026-10-29

- **Synchronize roster updates across expert and team settings panels** (Issue #33):
  - **Live catalog cache subscription**: Subscribed `TeamsPanel` and `TeamMenu` to catalog events, immediately updating expert member candidates and enabled states when custom experts are added, edited, or removed in the same settings session without requiring a panel reload;
  - **Global draft creation sync**: Propagated new catalog snapshots from in-chat AI draft confirmation dialogs to the shared client catalog state;
  - **Unified dropdown chevron transitions**: Standardized chevron icons and 180° rotation animations between bottom toolbar triggers and composer recommendation chips.

## 1.2.18 - 2026-10-27

- **Align composer trigger typography and hover state with host toolbar primitives**:
  - **Typography & Metrics Alignment**: Matched the composer bottom toolbar "Experts" trigger button metrics with host native controls (13px font size, 20px line height, 500 font weight, and 8px compact horizontal padding), eliminating font size and visual weight discrepancies;
  - **Hover State Harmonization**: Kept the secondary label color tone (`var(--dsw-alias-label-secondary)`) upon hover, surfacing the native `var(--dsw-alias-interactive-bg-hover)` capsule backdrop without abruptly flashing to bold black text (`label-primary`).

## 1.2.17 - 2026-10-27

- **Align expert recommendation UX with host Menu primitive and zero-occlusion upward expansion** (Issue #27 follow-up):
  - **Unified Upward Expansion (Zero Occlusion)**: Standardized both hero workspace row and dock top layouts to `side="top"`, ensuring menu surfaces strictly expand upwards from the trigger anchor, completely eliminating occlusion over the composer input and send button;
  - **Host Primitive Alignment & Style Cleanups**: Removed invasive `!important` absolute positioning overrides in favor of native `.sideTop` and `.alignEnd` rules in `@deepseek-ai/dsh-client-ui-primitives` `Menu`; replaced raw button anchor with native `Button variant="ghost" size="sm"` primitive;
  - **Two-Line Menu Layout**: Display candidates with primary name, team badge tag, and contextual match reason in a structured two-line list that smoothly closes on outside clicks;
  - **Double Scrollbar Prevention**: Omitted outer container `overflow-y: auto` to rely entirely on the host Menu primitive's internal `.scrollable .viewport` container;
  - **Real Unit Test Guarding**: Extracted `buildRecommendMenuItems` pure function with full Vitest coverage and mutation validation for localized item structures and team tags.

## 1.2.16 - 2026-10-26

- **Composer Task Recommendations**: Real-time expert and team recommendations above the chat input based on user draft semantics (Issue #27):
  - **Zero-Token Local Scoring Engine**: Client-side stop-word extraction and lightweight scoring (< 3ms) with 250ms debounce, incurring zero LLM token costs and network overhead;
  - **Native Styling and Centered Alignment**: Built with host primitives (`@deepseek-ai/dsh-client-ui-primitives` `Pill` / `Tooltip`) and aligned to composer CSS variables (`--dsh-composer-side-clearance`, `--dsh-composer-card-max-width`);
  - **One-Click Mention and Deduplication**: Click recommendation chips to insert references directly into the input; already mentioned experts are automatically excluded; includes an "Ignore" action to dismiss current suggestions;
  - **Configurable Toggle Switch (Default Off)**: Added dedicated toggle under plugin settings conforming to host volatile configuration rules for live hot-reload and persistence.
- **Enhanced Test Guarding & Mutation Hardening**: Extracted `resolveRecommendInputs` and introduced regression tests ensuring `ref` priority over `source` and safe fallback handling.

## 1.2.15 - 2026-10-26

- **Conversational creation for experts and expert teams**: Introduce dual \"Create with AI\" entry points next to creation actions in Experts and Expert Teams views (Issue #16):
  - Automatically jump to main chat with conversational prompt prefix and cursor auto-focused at the end;
  - Specialized tools (`propose_custom_expert` / `propose_expert_team`) render polished Markdown previews in chat with division categories, collapsed prompt blocks, and localized roster members with emojis;
  - Support multi-turn revisions in chat while strictly suppressing premature modal popups during ideation;
  - Trigger native host **Ask interaction card** for two-step confirmation upon explicit user confirmation;
  - Dynamically mount native drawer/modal editor with all proposed fields pre-filled for final human-in-the-loop review and persistence.
- **Fuzzy expert slug resolver for team assembly**: Introduce flexible multi-strategy alias resolution for team members, allowing LLMs to specify Chinese names, English display names, or short slugs, automatically resolving to valid in-repo expert slugs.
- **Session-bound proposal lifecycle**: Bind proposal storage and client auto-sensing to `sessionId`, ensuring multi-window and multi-session concurrency without cross-window popup collisions.
- **Enforce full width on single-line inputs**: Apply full container width styling across custom expert and team editor inputs, eliminating narrow 170px collapse and blank space.
- **Robust error handling for draft dialog**: Unwrap Remote RPC responses to properly trap revision conflicts and prevent silent fake success or white screen errors.

## 1.2.14 - 2026-10-26

- **Native bulk action dropdown menu in Experts settings**: Introduce a compact native "Batch actions" dropdown menu in the filter bar (Issue #16), dynamically linked with source, category, status, and search filters:
  - Support precise "Enable filtered (N) / Disable filtered (M)" for matching results, seamlessly transitioning to "Enable all (N) / Disable all" when unfiltered;
  - Provide confirmation dialogs displaying affected expert counts and reversible operation notes;
  - Adopt atomic execution scheduling and dynamic roster resolution (`performBulkCommit`) to completely eliminate silent overwrites caused by concurrent writes during confirmation dialog review.
- **Restore vertical scrollbar in sidebar workspace panel**: Add full height and `overflow-y: auto` styling to `.aag-main-panel`, restoring the primary workspace vertical scrollbar and preventing card truncation at the bottom of the viewport.
- **Optimize filter toolbar horizontal layout**: Compact wide action buttons into a native dropdown menu, reclaiming 140px+ of horizontal space and resolving search input compression collisions in compact settings dialogs.

## 1.2.13 - 2026-10-24

- Upgrade host admission policy: Declare `engines.dsh: ">=0.2.0-rc.1 <0.3.0-0"` to support the entire DeepSeek Harness `0.2.x` line (including `0.2.0-rc.1` onwards, future alphas, RCs, and stable releases) without requiring routine plugin version bumps.
- Decouple peerDependencies locks: Broaden all `@deepseek-ai/dsh-*` peer dependencies to the `0.2.x` generation range.
- Upgrade build-time development dependencies: Synchronize all `@deepseek-ai/dsh-*` devDependencies to latest `0.2.1-rc.3`.

## 1.2.12 - 2026-10-24

- Support DeepSeek Harness `0.2.1-rc.3` while retaining all existing supported versions.

## 1.2.11 - 2026-10-23

- **Add dedicated primary sidebar entry**: Support enabling a persistent sidebar entry via **Plugins → @michengai/dsh-agency-agents** config card (disabled by default). Clicking the sidebar entry opens the full 331-expert roster and team collaboration editor in a spacious 960px centered workspace view, removing viewport scrolling constraints in narrow settings dialogs. Safely reverts to default views when disabled.
- **Support independent online update toggle and platform locking**: Provide an "Online Updates" switch (enabled by default) to dynamically show or hide update checks and version badges. Supports enterprise environments locking updates via Cordis static configuration (`updater: false`).
- **Support reverse proxy deployment with base URI resolution**: Automatically resolve API and update endpoints against `document.baseURI`, preventing 404 errors when hosted behind prefix-stripping reverse proxies (e.g. `/app/dsh/`).
- **Harden endpoint security and volatile settings configuration**: Register runtime settings as volatile fields for seamless host mutations, enforce client token verification and content-type checks on settings routes, and handle oversized payloads without connection hanging.

## 1.2.10 - 2026-10-22

- Fall back to English when host locale preference is unselected: align host locale resolution with `@deepseek-ai/dsh-client-locale` by resolving `zh` and `zh-*` to Chinese and all other values (including unselected `undefined` or retrieval exceptions) to English, preventing Chinese expert names, tool descriptions, and durable subagent descriptor labels in English browser environments (PR #30).

## 1.2.9 - 2026-10-20

- Support pm2 and process wrapper environments for host module detection: extend host entry discovery to inspect `process.env.pm_exec_path`, `process.mainModule?.filename`, and `process.argv[1]`, fixing an issue where pm2 overwrites `process.argv[1]` with its container script, causing the host's `@deepseek-ai/schemastery` volatile config capability to be misdetected as unsupported and failing plugin activation at startup (Issue #26).

## 1.2.8 - 2026-10-19

- Align the Experts settings tabs and filter dropdowns with the archive plugin: archive-shaped segmented-tab track and slider geometry, 32px select triggers with trailing chevrons, ellipsis labels, and dense 30px menu rows.

## 1.2.7 - 2026-10-19

- Keep the expert-team editor inside the host modal padding box: move its action bar into the host `Modal` footer slot, give the content a flex scroll chain, and drop the hard-coded viewport heights (Issue #25).

## 1.2.6 - 2026-10-19

- Render the Experts settings nav icon as an independent CSS mask so third-party skins cannot hide it, and only decorate buttons with a direct host `svg` so wrapped icons keep the host layout.

## 1.2.5 - 2026-10-19

- Let the settings panel fill the host content column: remove the 760px cap and the now-dead centering declarations, so expert and team grids line up with the rest of the settings page.
- Keep the custom-expert footer outside the scrolling form: render it through the host `Modal` footer slot, cap the dialog with `max-height: 100%` instead of a viewport calc, and add a short-viewport regression test proving the action bar does not scroll away.
- Keep the expert-team detail dialog inside the viewport: give its content a flex scroll chain so long member duties and coordinator prompts remain reachable, with a short-viewport regression test.

## 1.2.3 - 2026-10-19

- Compact expert library tabs: align the top segmented tabs height to 32px with host select triggers and inputs, supply 14px vector stroke icons for Experts and Teams, and remove heavy shadows and excess container height.

## 1.2.2 - 2026-10-18

- Fix search focus loss and double clear icons: adopt host primitive `Input` directly and remove hand-rolled clear buttons with conditional wrapper elements, eliminating DOM reconstruction focus drops on initial keystroke and conflicting native cancel buttons (Issue #20).

## 1.2.1 - 2026-10-17

- Align destructive action buttons with the host warning pattern: expert delete, discard-changes, team-template restore, and expert-team removal confirmations use a red outline instead of the solid primary style, matching the skills plugin.

## 1.2.0 - 2026-10-17

**Breaking upgrade.** This version no longer supports DeepSeek Harness 0.1.x. Installing or enabling 1.2.0 on 0.1.2, 0.1.5, 0.1.7, or any other 0.1.x host is rejected by the version gate, and the plugin will not run. Upgrade the host to a version in the list below before installing this plugin.

Expert and expert-team settings stay in the host `agency-agents` namespace. This upgrade does not wipe them or require re-entry. Back up settings before downgrading to 1.0.x.

Supported hosts only:

- `0.2.0-rc.1`, `0.2.0-rc.2`
- `0.2.1-rc.1`, `0.2.1-rc.2`

`0.1.x` and `0.2.1-alpha.1` through `0.2.1-alpha.5` are rejected by the version gate, and the plugin will not run. Upgrade the host to one of the four release candidates above first.

Other changes:

- Remove Ant Design. Switches, dialogs, single-line inputs, and segmented tabs use host primitives. Member lists are a plain grid.
- Remove the settings install bridge kept only for 0.1.x (`settingsNamespace()`, `installSettingsSection`, `installSection`). 0.2.x uses volatile config fields.
- Drop dialog props the host does not accept (width, stacking, mask, and closable flags). Close buttons have a localized name, search fields can be cleared, and switches pass their name through the host `label`.
- Side editor drawers are now centered modals. Confirmation dialogs keep the host default width. Expert-team editing, member picking, and details are 760px.
- Icon-only buttons are 22px outline controls, matching the skills plugin.
- Confirmation copy uses the host modal description slot. Confirm buttons use the host solid primary style instead of a red outline override.
- Team template and custom prompt sources use the host segmented control instead of a hand-styled selected state.
- Dialogs no longer restyle host input and textarea borders, padding, or focus rings.
- Update and prompt preview dialogs use the host default width instead of a forced 680px.
- Fix search input right-edge overflow in expert discovery popover by applying box-sizing: border-box.
- Align composer discovery dialog surface with host modal card tokens and 8px switcher spacing.
- Member replace is a 22px icon button, and its accessible name uses the expert name.
- Declare `@deepseek-ai/dsh-client-ui-primitives` as a peer and include it in the browser module load order.

## 1.0.20 - 2026-10-16

- Adopt official host `@deepseek-ai/dsh-client-ui-primitives` `Menu` and `Button` primitives, completely eliminating custom select/dropdown logic and Ant Design Select dependencies.
- Cards, dialogs, and controls use the host radius scale and semantic background tokens, so frosted-glass themes are no longer blocked by hardcoded solid fills.
- Elevate dropdown visual fidelity with native frosted glass (`blur(16px)` / `blur(20px)`), prominent shadows, and fine hairline borders.
- Streamline card action footer into compact 32px height with icon-only controls (View, Copy & Customize, Edit, Delete), eliminating visual clutter and redundant prompt copy actions.
- Wrap card division categories in refined pill badges and eliminate vertical empty holes on single-line titles.
- Unify confirmation modal button styling with lightweight hairline outline danger feedback and enhanced dialog copy.
- Keep a visible keyboard focus ring on confirmation dialog buttons, and keep delete or discard buttons red on hover.

## 1.0.19 - 2026-10-15

- Support DSH `0.2.1-alpha.3` while retaining all existing supported versions; pin development `@deepseek-ai/dsh*` dependencies to host `0.2.1-alpha.3` and Cordis to `4.0.5-alpha.2`.
- Drop removed host package `@deepseek-ai/dsh-invariants` from development dependencies (gone since alpha.1).
- Adapt the subagent breaking change: start-time `persona` / `toolFilter` are gone on DSH 0.2.1-alpha.3+; use `startActivation` with `delivery: 'caller'`, and restore expert persona plus delegated-tool denylist on the child's `agent/created` via a scoped persona section and `tools.restrict`. Older hosts that still expose `ctx.subagents.start` keep the previous start-time fields.
- Agent Team continues to use `sendMessage` direct delivery.

## 1.0.18 - 2026-10-13

- Native team member cards show each expert's localized name on both the current and previous host card layouts. Task titles and owner identifiers stay unchanged.
- The lead card shows the expert team name when a task title exactly matches that team. If the match is missing or ambiguous, the card stays `lead`.
- Stopping the parent session now stops subagents started by this plugin instead of waiting for them to finish.
- The plugin supports the host's newer subagent start API and still works with the previous API.

## 1.0.17 - 2026-10-12

- Synchronized the latest experts from upstream `agency-agents` and `agency-agents-zh`, expanding the bundled roster to 331 specialists.
- Added 9 upstream experts with complete Chinese translations: ATS Validator Architect, China Network Engineer, PDF Engine Architect, Platform Engineer, ServiceNow Developer & Mentor, Universal Document Compiler, Developer Community Builder, DX Engineer, and Focus Music Architect.
- Added 1 Chinese edition specialist with complete English persona: Search Growth Orchestrator.

## 1.0.16 - 2026-10-12

- Scrolling the expert list in Settings no longer jumps. Every card keeps the same height, including titles that fit on one line.

## 1.0.15 - 2026-10-12

- Support DSH `0.2.1-alpha.2` while retaining all existing supported versions.

## 1.0.14 - 2026-10-12

- When you name an expert, the assistant calls that expert immediately instead of analyzing the task first.
- Expert and team requests should be a short brief: the goal, constraints, and file paths. Do not paste source code into the request.
- A single expert task can be up to 2,000 characters. A team task can be up to 20,000 characters. Longer text is rejected with a prompt to summarize and retry.
- A running expert is labeled with the expert name.

## 1.0.13 - 2026-10-10

- When building a team, Add member starts with enabled experts so you can pick from the ones you already use.
- Disabled experts can still join a team. If you do not want to use an expert on its own, switch status to All or Disabled.

## 1.0.12 - 2026-10-10

- After saving an expert team, you can keep editing an enabled custom expert. You no longer need to disable it first.
- A save in the same window is no longer mistaken for a change from another window.

## 1.0.11 - 2026-10-07

- Official Desktop can update this plugin in place. It no longer targets the web profile by mistake.
- A new version is marked with a warning color. Version numbers keep their normal color.
- After updating, fully quit and reopen DSH Desktop.

## 1.0.9 - 2026-10-06

- The installed-plugin list shows “Agency Agents” and a localized description instead of the package name. The remote entry shows “Agency Agents remote”. Titles and descriptions come from `meta.title` and `meta.description` in `locale/zh.json`, `locale/en.json`, and `locale/remote/`.
- Installing from GitHub now includes the compiled runtime, so no manual build is required.

## 1.0.8 - 2026-10-05

### Improvements

- Opening and switching sessions stays smoother when the MCP connector is also enabled.
- Expert team tools follow the current language and still update immediately when switching between Chinese and English.

## 1.0.7 - 2026-09-30

### Improvements

- Support DeepSeek Harness 0.2.0-rc.2, and keep the previously supported release candidates.

## 1.0.6 - 2026-09-28

### Improvements

- Support DeepSeek Harness 0.2.0-rc.1, and keep the previously supported release candidates.

## 1.0.5 - 2026-09-25

### Improvements

- Support DeepSeek Harness 0.1.7-rc.2, and keep the previously supported release candidates.

## 1.0.4 - 2026-09-25

### Fixes

- Agency Agents now starts on DSH 0.1.7-rc.1 installed globally on Linux or in Docker, and still reads the current settings.

## 1.0.3 - 2026-09-24

### Improvements

- Support DeepSeek Harness 0.1.7-rc.1, and keep the previously supported release candidates.
- Alpha releases are no longer supported.

### Fixes

- Settings still load correctly on DSH 0.1.7-rc.1.

## 1.0.2 - 2026-09-23

### Improvements

- Support DSH 0.1.7 while keeping previously supported versions.
- Expert and team pickers show avatars. Custom experts no longer ask for a summon emoji.
- Team lists stay in sync between the chat menu and settings.
- Expert and team counts sit on the tabs, including how many are enabled.
- Settings look more consistent and follow the system light or dark appearance.
- Team cards no longer offer “Copy prompt”. View the coordinator prompt in team details when needed.

### Fixes

- Expert menus no longer show text from behind the panel.
- Settings on newer DSH versions read the current configuration correctly.

## 1.0.1 - 2026-09-21

### Improvements

- Significantly reduced plugin size to improve loading of expert and team pages.
- Improved Chinese and English messages and consistency when switching languages.
- Updated feature screenshots and usage guidance.

### Fixes

- Fixed separators disappearing when entering multiple tags.
- Fixed some experts unexpectedly losing their enabled state when enabling a team.
- Made validation messages clearer so fields needing attention are easier to find.
- Fixed issues with collaboration status display and compatibility with older DSH versions.

## 1.0.0 - 2026-09-21

The first 1.0 release expands individual specialists into configurable expert-team collaboration. It retains the package name, 321 bundled specialists, 22 divisions, and existing individual-expert workflows. The following covers the changes since 0.1.44.

### Retained individual-expert capabilities and tools

- Retain 321 bundled experts across 22 divisions, prompt viewing/copying, category/status/localized keyword filters, enablement, and selection through the composer or @.
- Retain up to 200 custom experts with creation, copying, avatars and summon emoji, editing, save-and-enable, disabling, and permanent deletion; preserve name-conflict and concurrent-revision checks.
- Keep list_experts, summon_expert, and summon_experts; add list_expert_teams, get_expert_team, and summon_expert_team for reading team rules before delegation and final synthesis.
- Preserve the settings version display, update checking/feedback, and trusted external root, provider, divisions, and maxDepth configuration. Do not add an External source tab.
### Five built-in teams and custom teams

- Add Product Review Team, Technical Review Team, Content Planning Team, Data Analysis Team, and Research Team. Each includes three independent expert roles, a shared goal, delivery requirements, task examples, and a dedicated coordinator template.
- Create custom teams, copy built-in teams, inspect details, edit, enable, disable, and delete. Each team contains 2–8 distinct experts; up to 100 custom teams are supported.
- Configure a name, description, up to three tags, member duties and instructions, shared goal, constraints, delivery requirements, and 1–3 examples. Custom coordinator prompts allow up to 12,000 characters.
- Use the team coordinator template, customize it, or restore it. Rules cover preparation, delegation, evidence checks, disagreements, failures, and final delivery. The existing main conversation coordinates; no extra leader subagent is created.
- Confirm and enable required experts when enabling a team. Disabling or deleting a team does not disable its members or delete historical conversations.

### Unified expert and team management

- Add an underlined Expert teams tab inside Settings → Experts, sharing the title, version, and links. Preserve individual experts' All/Built-in/Custom source filters, categories, status, and search.
- Preserve expert filters across tab switches. Place counts at the right of the tabs, with source filters and create/refresh actions on one row. Teams gain equivalent source/status filters, search, empty states, refresh, and more menus.
- Share cards, editor drawers, save footers, prompt previews, and confirmation dialogs. Confirm deletion and discarding unsaved changes. Retain drafts on revision conflicts, review current settings before saving, and allow deleted experts to continue as new experts.
- Remove redundant source badges and expand all five team descriptions. Team descriptions grow with their content to avoid truncating English, while card actions remain compact.
- Align buttons, inputs, dropdowns, and focus states with Archive Manager using compact sizing and official theme backgrounds/borders. Enabled switches are green, disabled switches gray, with text labels; support dark/light themes and narrow layouts.

### Chat selection, examples, and draft protection

- Switch to teams in the Experts composer picker, search, inspect details, enable, and select. The @ picker supports native team references with short localized names.
- Selecting a team or example updates the draft without sending it. Protect existing text, attachments, and references; confirm team replacement or example insertion in a themed dialog.
- Recheck the draft revision after asynchronous confirmation. If the draft changed meanwhile, stop insertion and ask the user to select again rather than overwriting new input.
- Preserve full-roster individual-expert search, enable-and-select, bilingual examples for eight representative specialists, conflict feedback, and retry behavior.

### Ordinary subagents and native Agent Team

- Check host capability separately from service enablement and tool availability in the current Agent scope, without modifying host settings.
- Use ordinary subagents when unsupported. Recommend enabling Team when supported but disabled, while allowing ordinary execution. Use native Agent Team when services and tools are ready. Explicit maxDepth continues through ordinary mode to enforce depth limits.
- Ordinary mode performs one parallel analysis with up to four concurrent experts. Freeze team, member, and task settings before execution so later edits cannot change the running assignment.
- Native mode integrates members, shared tasks, task claiming, result messages, and asynchronous waiting. Reuse idle or offline members for the same team/expert; do not redispatch busy or failed members.
- Accepted native dispatch means started, not completed. The main conversation waits for actual results for the current tasks before verifying and summarizing. Mid-dispatch failures do not automatically switch to ordinary mode and duplicate work.
- Localize new child-session expert names in both modes. Adapt native roster display names while retaining stable identities, message routing, and reuse. Do not rewrite old ordinary-session titles or host model labels.

### Collaboration quality and failure handling

- Provide team-specific briefs, role boundaries, structured member reports, coordinator checklists, and handoff rules. Consolidate duplicate findings while preserving evidence, disagreements, and open questions.
- Ordinary mode reports responsibility coverage and member success/failure, preserving completed results when others fail. Isolate persona-read failures, reject empty results, and do not automatically add model rounds or retries.
- Cancellation prevents queued work from starting, settles in-flight launches, and interrupts native members started by this invocation. Report cleanup failures explicitly.
- Preserve child-tool isolation and recursion guards; experts cannot summon more experts or start another team round.

### Complete localization, documentation, and release assets

- Complete Chinese/English UI, details, editors, confirmations, errors, tool descriptions, and runtime feedback, plus all five teams' names, descriptions, tags, duties, examples, and coordinator rules.
- Language changes preserve custom content and unsaved drafts. Only system presets are localized; both built-in Chinese and English names participate in collision checks, and stable IDs remain unchanged.
- Regenerate separate Chinese and English 3:1 WebP banners without version numbers. Replace the Node README badge with supported DSH versions, and refresh bilingual feature and upgrade documentation.
- Set the version baseline to 1.0.0. Generate bilingual release notes from the matching changelog entries to keep feature lists aligned.

- Stop tracking compiled `lib` in Git. The release gate builds and transfers verified artifacts to npm publishing; npm packages retain the runtime `lib` files.

### Upgrade, compatibility, and validation limits

- Retain support for DSH 0.1.0-rc.8, 0.1.1-rc.2, 0.1.2-rc.1, 0.1.5-rc.1, 0.1.5-rc.2, 0.1.6-alpha.1, and 0.1.6-alpha.2. This does not claim coverage of every intervening or future version. Native Team also depends on installation and enablement.
- Existing expert enablement and custom experts remain in the host agency-agents settings namespace; team settings use that namespace too. No expert-file migration is required. Back up settings before downgrading: old versions lack teams and may not preserve team fields on writes.
- The engineering regression baseline passes 199 unit/host-integration tests and 40 browser tests, including opt-in visual validation. Fix the old visual fixture that passed despite missing theme variables. Type checks, builds, and package validation pass.
- Browser tests use real components with mocked Remote services, and model providers are test doubles. These results do not validate real-model summary quality or every supported host end to end. Native model labels remain host-owned and may show creation-time models.

## 0.1.44 - 2026-09-18

- Add compatibility with DSH `0.1.6-alpha.2` while retaining support for previously supported versions.
- Keep Remote mounting on both alpha.1 and alpha.2 hosts, and resolve the current chat session after `sessions.list.current` was removed.
- Stop flashing the loading state under the expert search box when the roster is already cached.

## 0.1.43 - 2026-09-16

- Add compatibility with DSH `0.1.6-alpha.1` while retaining support for previously supported RC versions.

## 0.1.42 - 2026-09-13

- Choose experts from a compact category and emoji list, retaining the original category and localized-name order, with English prefix search to find and enable disabled experts. The `@` shortcut continues to show enabled experts.
- Automatically insert bilingual task examples for eight representative experts when the task body is empty. Existing requests are preserved, with no copying required.

## 0.1.41 - 2026-09-12

- Fix navigation from the chat Experts button to Settings → Experts when all experts are disabled, supporting both native DSH dialogs and Codex UI settings pages.

## 0.1.40 - 2026-09-11

- Fix the Experts plugin moving the attachment button to the end of the toolbar, preserving the original host button order.

## 0.1.39 - 2026-09-11

- Add compatibility with DSH `0.1.5-rc.2` while retaining support for previously supported RC versions.

## 0.1.38 - 2026-09-10

- Support DSH `0.1.5-rc.1` while retaining compatibility with validated older versions.
- Restore focus after closing prompt previews for smoother keyboard navigation.
- Fix startup warnings and cleanup of previously deleted experts on older DSH versions.

## 0.1.37 - 2026-09-10

This version was not published to npm. Please use `0.1.38` instead.

## 0.1.36 - 2026-09-09

- Create custom experts with your own instructions or adapt built-in experts, then select them using @ or the Experts button.
- Filter, edit, enable, disable, and permanently delete experts. Drafts are preserved when edits from multiple windows conflict.
- Improve expert menus and keyboard navigation, and fix prompt viewing, copying, and expert invocation issues.

## 0.1.35 - 2026-09-09

- Improve Expert Settings layout so buttons no longer crowd the title and version, with support for the native DSH interface.

## 0.1.34 - 2026-09-08

- Fix clipped expert menus when many experts are enabled, with scrolling within the available space.
- Keep expert cards in place when toggling them for smoother consecutive actions.

## 0.1.33 - 2026-09-07

- Added independent in-product update checks with automatic updates when a verified DSH update service is available and a profile-specific manual fallback otherwise.
- Removed the update-button dependency on `react-dom/client` so the client can load on Hosts that do not register that module id.

## 0.1.32 — 2026-09-05

- Completed bilingual coverage for all 321 experts: English names, descriptions, and personas now render in English, while every expert has a Chinese display name and Chinese persona.
- Added 48 missing or corrected Chinese personas and localized 32 China-focused experts for English sessions; cleaned residual Chinese fragments from otherwise English personas.
- Flattened 15 game-development personas to the catalog's supported directory layout and added their Chinese counterparts so view, copy, and summon resolve the same prompt.
- Added catalog-wide regression tests for bilingual name uniqueness, persona availability, and locale integrity.

## 0.1.31 — 2026-09-05

- Expanded the bundled roster to 321 experts across 22 divisions, merged localized specialists, and redesigned Expert Settings with compact two-column cards, avatars, category search, and enable switches.
- Unified the persona source used by view, copy, and summon. Chinese sessions now inject the Chinese persona with English fallback, while custom `root` catalogs no longer display unrelated bundled prompts.
- Kept search and division filters active together, made copied feedback expire automatically, and removed duplicate Chinese assets, the obsolete list view, and unused filter labels.
- Replaced five bundled Lucide component imports with equivalent inline paths so the client bundle no longer contains the complete icon library.
- Loaded only frontmatter metadata in bounded chunks when building the roster instead of reading or retaining all 321 persona bodies at startup. Prompt requests now fail explicitly while the shared source is unavailable, preventing custom catalogs from silently falling back to bundled prose, and obsolete list-view locale entries were removed.

## 0.1.30 — 2026-09-03

- When no experts are enabled, the composer Experts button opens Settings → Experts. It only clicks a uniquely labeled Settings trigger and ignores composer dialogs such as the + button.

## 0.1.29 — 2026-09-03

- Updated the DSH development baseline to `0.1.2-rc.1` while retaining the existing `>=0.1.0-rc.5 <0.2.0` peer compatibility range.
- Added the RC.1-required `dsh-session-projection` and `dsh-util-time` development peers, refreshed the pnpm release-age exemptions and lockfile, and updated manifest regression coverage.

## 0.1.28 — 2026-09-03

- Added GitHub and Issues actions beside the plugin settings title, matching the archive manager's labels and icons.
- Added DSH `0.1.2-alpha.5` compatibility, removed obsolete renderer/session injection and the unused Runtime bundling exemption, and isolated RC Runtime types from the alpha slot registry.
- Set DSH peer dependencies to `>=0.1.0-rc.5 <0.2.0`, pinned development DSH packages to `0.1.2-alpha.5`, and added manifest regression coverage.
- Added a narrowly scoped pnpm release-age exemption for the locked DSH alpha.5 packages so trusted publishing can install the newly released compatibility baseline.

## 0.1.26 — 2026-09-02

- Replaced composer text injection with native expert-reference chips. Chips display only the localized expert name and the host icon; internal identifiers remain private.
- Kept the expert picker open and displayed a localized error when chip insertion is rejected.
- Required DSH RC.6 or newer, removed slug-based listing and selection guidance, and made removed-expert chips serializable without exposing their internal identifier.
- Consecutive expert selections append chips after the existing expert prefix; clipboard and serialized chip text use a non-breaking space separator to preserve visible separation in rendered messages.
- Normalized expert-name matching consistently and localized duplicate-name catalog errors to the active interface language.

## 0.1.25 — 2026-09-01

- Fixed expert emoji icons disappearing on DSH `0.1.2-alpha.3`, where candidate `icon` values are restricted to built-in reference icon names.
- Moved each emoji into the visible candidate name and resolved the clean expert name from its slug when picked, so summon instructions remain unchanged.
- Added regression coverage for Chinese and English labels, clean pick names, and unknown-expert fallback behavior.

Published package: [`@michengai/dsh-agency-agents@0.1.25`](https://www.npmjs.com/package/@michengai/dsh-agency-agents/v/0.1.25).

## 0.1.24 — 2026-09-01

- Fixed raw keys such as `division.design` and `division.engineering` appearing as group titles in the Chinese `@` expert menu.
- Fixed expert emoji icons taking up space without rendering on Windows by applying a color-emoji font stack to expert menu items.
- Group titles now follow the active interface language and refresh after locale changes; added coverage for Chinese, English, and unknown-division fallback behavior.

Published package: [`@michengai/dsh-agency-agents@0.1.24`](https://www.npmjs.com/package/@michengai/dsh-agency-agents/v/0.1.24).

## 0.1.23 — 2026-08-31

- Added a compatibility adapter for the DSH settings API so the plugin works with both the legacy RC runtime and `@deepseek-ai/dsh@0.1.2-alpha.2`.
- Added regression coverage for both settings API shapes and rebuilt the published bundles.

Published package: [`@michengai/dsh-agency-agents@0.1.23`](https://www.npmjs.com/package/@michengai/dsh-agency-agents/v/0.1.23).
