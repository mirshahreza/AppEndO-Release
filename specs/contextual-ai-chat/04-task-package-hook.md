# CACL-0-5 — Task package Ask AppEndO hook

Blocked on Task management package UI ([#388](https://github.com/mirshahreza/AppEndO/issues/388)).

## When tsk-package ships list/detail

1. Add `task` to `AI_CHAT_CONTEXT_ENTITY_TYPES` in `chatContextEntity.ts`.
2. Implement `ChatContextEntityLoaders.task` with the same read rule as the Task GET API.
3. Add culture keys (en/fa/ar overlays): `tsk.askAppendo.button`, `.sessionTitle`, `.prompt`.
4. Extend `CACL_ENTITY_CULTURE_KEYS` in `caclLaunchCulture.ts`.
5. Wire row/detail buttons via `buildAiChatLaunchDescriptorForEntity('task', id, source, t)` and `launchEndoWithEntity`.
6. Optional: `buildAskAppendoGridRowActionItem` on the Task list grid.

Until then, `task` stays out of `AI_CHAT_CONTEXT_ENTITY_TYPES` so deep links and launch descriptors cannot target Tasks.