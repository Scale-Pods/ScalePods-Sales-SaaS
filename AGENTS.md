# ScalePods Sales SaaS — Workspace Engineering & UI Rules

Before modifying or creating any UI component, layout, modal, drawer, table, or dashboard view under `src/`:

1. **Mandatory Skill:** Read and enforce [`.agent/skills/scalepods-ui-craft/SKILL.md`](.agent/skills/scalepods-ui-craft/SKILL.md).
2. **Surface & Restraint:** Follow the `#09090B` canvas / `#101013` card / `#16161A` elevated surface palette, `border-white/[0.08]` hairlines, single `#2563EB` primary accent, `tabular-nums`, and zero sparkle/emoji clutter.
3. **Progressive Disclosure:** Keep visible copy to 1 concise line max; place deeper explanations inside `<InfoHoverCard />`.
4. **Overflow & Select Containment:** Always apply `min-w-0` on flex children, `w-full max-w-full overflow-x-auto` on table wrappers, and `truncate pr-8` + concise option labels on dropdowns.
5. **Client Safety:** Always inspect `npm run build` / `tsc --noEmit` and zero-console/zero-overflow checks cleanly after UI edits.
