// Owner: Agent D. Settings sheet: theme, coach speed, equipment summary, backup, restart onboarding,
// dev-data reset (mock mode only) and version.

import { h, button, append, replaceChildren, segmented, openSheet, inlineConfirm, toast, safe, errorText, lsGet, plural } from "./components.js";
import { prettifyId } from "./ops.js";
import { CLEAR_CHAT_COPY, rememberBeforeClear } from "./chat.js";

const UI_VERSION = "1.0.0";

/**
 * Open the settings sheet.
 * @param {any} ctx app context
 * @returns {void}
 */
export function openSettings(ctx) {
  const { store, runtime, catalog, coach } = ctx;
  let off = () => {};
  openSheet({
    title: "Settings",
    id: "settings-sheet",
    onClose: () => off(),
    build: (api) => {
      const body = h("div", { class: "settings" });
      const render = () => replaceChildren(body, sections(api));
      off = ctx.on(["state", "profile"], () => {
        // keep focus stable: only refresh the equipment block on profile changes
        const eq = body.querySelector("#settings-equipment");
        if (eq) eq.replaceWith(equipmentSection(api));
      });
      render();
      return body;
    },
  });

  function sections(api) {
    const state = ctx.data.state;
    const theme = state?.settings?.theme || lsGet("pt.theme") || "system";
    const tier = state?.settings?.chatTier === "quick" ? "quick" : "default";

    const themeSeg = segmented({
      id: "settings-theme",
      label: "Theme",
      options: [{ value: "system", label: "System" }, { value: "light", label: "Light" }, { value: "dark", label: "Dark" }],
      value: theme,
      onChange: (v) => {
        ctx.applyTheme(v);
        if (store) Promise.resolve(store.state.update({ settings: { ...(ctx.data.state?.settings || {}), theme: v } })).catch(() => {});
      },
    });

    const speedSeg = segmented({
      id: "settings-speed",
      label: "Coach speed",
      options: [{ value: "default", label: "Smart" }, { value: "quick", label: "Fast" }],
      value: tier,
      onChange: (v) => {
        if (store) Promise.resolve(store.state.update({ settings: { ...(ctx.data.state?.settings || {}), chatTier: v } })).catch((err) => toast({ text: errorText(coach, err), kind: "error" }));
      },
    });

    const reviewSeg = segmented({
      id: "settings-review",
      label: "Summary after each workout",
      options: [{ value: "on", label: "On" }, { value: "off", label: "Off" }],
      value: state?.settings?.reviewAfterWorkout === false ? "off" : "on",
      onChange: (v) => {
        if (store) Promise.resolve(store.state.update({ settings: { ...(ctx.data.state?.settings || {}), reviewAfterWorkout: v === "on" } })).catch((err) => toast({ text: errorText(coach, err), kind: "error" }));
      },
    });

    return [
      group("Appearance", [row("Theme", "Follows your iPhone unless you pick one.", themeSeg, "settings-theme")]),
      group("Coach", [
        row("Coach speed", "Smart thinks more. Fast answers sooner, for quick logging at the gym. Plans always use the most capable model.", speedSeg, "settings-speed"),
        row("Summary after each workout", "When you finish and save a workout (Plan, workout sheet or History), the coach writes a short summary in the Coach chat, asks about anything missing from the log and gives tips for next time. It may adjust the rest of the week (each change has Undo). Uses one Claude request.", reviewSeg, "settings-review"),
      ]),
      heartRateSection(),
      equipmentSection(api),
      dataSection(api),
      runtime?.mode === "mock" && runtime.dev ? devSection() : null,
      h("p", { class: "settings-version num" }, `Personal Trainer ${UI_VERSION} · ${runtime?.mode === "mock" ? "dev mode" : "live"}`),
    ];
  }

  function group(title, children, id) {
    return h("section", { class: "set-group", id, "aria-label": title }, h("h3", { class: "set-group-title" }, title), children);
  }

  function row(label, hint, control, labelFor) {
    return h("div", { class: "set-row" },
      h("div", { class: "set-row-text" }, h("span", { class: "set-label", id: `${labelFor}-label` }, label), hint ? h("span", { class: "set-hint" }, hint) : null),
      control,
    );
  }

  /**
   * v3 (Agent C): max HR, threshold HR (LTHR) and resting HR in profile.experience.running. The app turns the plan's
   * HR zones into bpm from them (LTHR first, else max HR); saved on change, with Undo.
   */
  function heartRateSection() {
    const run = ctx.data.profile?.experience?.running || {};
    const status = h("p", { class: "set-hint hr-zones num", id: "settings-hr-zones", "aria-live": "polite" });
    const showZones = (profile) => {
      const z2 = safe(() => ctx.core.hrZoneBpm(2, profile), null);
      const z4 = safe(() => ctx.core.hrZoneBpm(4, profile), null);
      status.textContent = z2
        ? `Easy (zone 2) ${z2.lo}-${z2.hi} bpm · threshold (zone 4) ${z4.lo}-${z4.hi} bpm · from ${z2.basis === "lthr" ? "threshold HR" : "max HR"}`
        : "Without these, runs show the zone and effort (RPE, talk test) only.";
    };
    showZones(ctx.data.profile);
    const fields = [
      ["maxHr", "Max HR", "Highest HR you've seen in a hard race or test, e.g. 188."],
      ["lthr", "Threshold HR (LTHR)", "Average HR over the last 20 min of a hard 30-min solo run. Used first when set."],
      ["restingHr", "Resting HR", "Morning, before getting up. Optional."],
    ];
    const bounds = ctx.core.HR_BOUNDS || {};
    const inputs = fields.map(([key, label, hint]) => {
      const id = `settings-hr-${key}`;
      const input = h("input", {
        id, class: "input input-num hr-input", type: "text", inputmode: "numeric", autocomplete: "off", placeholder: "bpm",
        value: run[key] ?? "", "aria-describedby": `${id}-hint`,
        onChange: async (e) => {
          const raw = String(e.target.value || "").trim();
          const v = raw === "" ? null : Math.round(Number(raw.replace(",", ".")));
          const [lo, hi] = bounds[key] || [20, 250];
          if (v != null && (!Number.isFinite(v) || v < lo || v > hi)) {
            toast({ text: `${label}: enter ${lo}-${hi} bpm, or leave it empty.`, kind: "error" });
            e.target.value = run[key] ?? "";
            return;
          }
          if (!store) return;
          try {
            const res = await store.profile.update({ experience: { running: { [key]: v } } });
            run[key] = v;
            showZones(res?.profile || { ...ctx.data.profile, experience: { ...ctx.data.profile?.experience, running: { ...run } } });
            toast({ text: v == null ? `${label} cleared` : `${label} saved · ${v} bpm`, action: res?.undo ? { label: "Undo", fn: () => res.undo() } : undefined });
          } catch (err) {
            toast({ text: errorText(coach, err), kind: "error" });
          }
        },
      });
      return h("div", { class: "set-row hr-row" },
        h("div", { class: "set-row-text" },
          h("label", { class: "set-label", for: id }, label),
          h("span", { class: "set-hint", id: `${id}-hint` }, hint),
        ),
        input,
      );
    });
    return group("Heart rate", [...inputs, status], "settings-hr");
  }

  function equipmentSection(api) {
    const profile = ctx.data.profile;
    const locs = profile?.equipment?.locations || [];
    const sched = profile?.schedule;
    const items = locs.filter((l) => (l.items || []).length || l.dumbbellMaxKg || (l.kettlebellsKg || []).length);
    const content = items.length ? items.map((l) => {
      const names = (l.items || []).map((id) => safe(() => catalog.EQUIPMENT?.[id]?.name, "") || prettifyId(id));
      const extras = [
        l.dumbbellMaxKg ? `Dumbbells up to ${l.dumbbellMaxKg} kg` : null,
        (l.kettlebellsKg || []).length ? `Kettlebells ${l.kettlebellsKg.join(", ")} kg` : null,
      ].filter(Boolean);
      return h("div", { class: "eq-loc" },
        h("p", { class: "eq-name" }, l.name || prettifyId(l.id), l.id === profile?.equipment?.defaultLocationId && locs.length > 1 ? h("span", { class: "eq-default" }, "default") : null),
        h("p", { class: "eq-items" }, `${plural(names.length, "item")}: ${names.join(", ")}`),
        extras.length ? h("p", { class: "eq-items" }, extras.join(" · ")) : null,
      );
    }) : [h("p", { class: "set-hint" }, "No equipment saved yet. The coach asks about it during setup.")];
    return h("section", { class: "set-group", id: "settings-equipment", "aria-label": "Training setup" },
      h("h3", { class: "set-group-title" }, "Equipment"),
      sched?.daysPerWeek ? h("p", { class: "eq-sched num" }, `${sched.daysPerWeek} days a week · ${sched.minutesPerSession || 60} min sessions`) : null,
      content,
      store ? button({
        id: "settings-equipment-edit",
        label: "Change with the coach",
        icon: "coach",
        kind: "secondary",
        small: true,
        onClick: () => {
          api.close();
          ctx.chat?.prefill("I want to update my equipment: ");
        },
      }) : null,
    );
  }

  function dataSection(api) {
    const children = [];
    const status = h("p", { class: "set-hint", role: "status", "aria-live": "polite" });
    if (runtime?.downloads && store) {
      children.push(row("Backup", "Save everything (profile, log, plans, chat) as a JSON file.",
        button({
          id: "settings-backup",
          label: "Download backup",
          icon: "download",
          kind: "secondary",
          small: true,
          onClick: async (e) => {
            const btn = e.currentTarget;
            btn.disabled = true;
            status.textContent = "Preparing…";
            try {
              const data = await store.exportAll();
              const text = typeof data === "string" ? data : JSON.stringify(data, null, 2);
              const res = await runtime.downloads.save({ filename: `personal-trainer-backup-${ctx.today()}.json`, data: text });
              status.textContent = res?.status === "delivered" ? "Sent." : "Backup saved.";
            } catch (err) {
              const code = err?.code;
              status.textContent = code === "declined" ? "" : code === "rate_limited" ? "A save prompt is already open. Try again in a moment." : "The backup couldn't be saved in this view.";
            } finally {
              btn.disabled = false;
            }
          },
        }), "settings-backup"));
      children.push(status);
    }
    if (store) {
      const host = h("div", { class: "set-confirm-host" });
      const restartBtn = button({
        id: "settings-restart",
        label: "Restart setup",
        icon: "refresh",
        kind: "secondary",
        small: true,
        onClick: () => inlineConfirm(host, {
          text: "Restart the setup chat? Your log and plans stay. The coach asks the setup questions again and updates your profile.",
          confirmLabel: "Restart setup",
          danger: false,
          idPrefix: "settings-restart",
          onConfirm: async () => {
            try {
              await store.profile.update({ onboarded: false });
              await store.state.update({ onboarding: { status: "not_started" } });
              await Promise.resolve(safe(() => store.chat.append({ role: "event", text: "Setup restarted", actions: [], error: null }), null)).catch(() => {});
              api.close();
              ctx.nav("coach");
            } catch (err) {
              toast({ text: errorText(coach, err), kind: "error" });
            }
          },
        }),
      });
      append(host, [row("Setup", "Go through the onboarding chat again: safety check, goals, schedule, equipment.", restartBtn, "settings-restart")]);
      children.push(host);

      const clearHost = h("div", { class: "set-confirm-host" });
      const clearBtn = button({
        id: "settings-clear-chat",
        label: "Clear chat",
        icon: "trash",
        kind: "secondary",
        small: true,
        onClick: () => {
          const doClear = async (remember) => {
            if (ctx.chat?.isBusy?.()) {
              toast({ text: "Wait for the coach to finish, then clear the chat." });
              return;
            }
            const label = clearHost.querySelector(remember ? "#settings-clear-chat-yes span" : "#settings-clear-chat-forget span");
            if (label) label.textContent = remember ? "Saving summary…" : "Clearing…";
            const ok = ctx.chat?.clear ? await ctx.chat.clear({ remember }) : await clearDirect(remember);
            if (ok) {
              api.close();
              ctx.nav("coach");
            }
          };
          inlineConfirm(clearHost, {
            text: CLEAR_CHAT_COPY,
            confirmLabel: "Keep a summary",
            danger: false,
            idPrefix: "settings-clear-chat",
            onConfirm: () => doClear(true),
            alt: { label: "Forget this chat", kind: "danger", idSuffix: "forget", onConfirm: () => doClear(false) },
          });
        },
      });
      append(clearHost, [row("Conversation", "Delete the chat messages and start a fresh conversation, with or without a summary for the coach's memory. Your profile, plans and history stay.", clearBtn, "settings-clear-chat")]);
      children.push(clearHost);
    }
    return children.length ? group("Your data", children) : null;
  }

  /** Fallback when the Coach tab failed to mount: clear through the store with an Undo toast. */
  async function clearDirect(remember = true) {
    try {
      const note = remember ? await rememberBeforeClear(coach) : "nothing added to memory";
      const res = await store.chat.clear();
      toast({ text: note ? `Chat cleared · ${note}` : "Chat cleared", action: { label: "Undo", fn: () => res?.undo?.() } });
      return true;
    } catch (err) {
      toast({ text: errorText(coach, err), kind: "error" });
      return false;
    }
  }

  function devSection() {
    const host = h("div", { class: "set-confirm-host" });
    const go = async (seed) => {
      try {
        await runtime.dev?.reset?.();
        if (seed) await runtime.dev?.seed?.({ force: true });
      } catch {
        /* dev convenience only */
      }
      const url = new URL(window.location.href);
      url.searchParams.delete("seed");
      window.location.replace(url.toString());
    };
    append(host, [
      row("Reset dev data", "Clears the in-browser database and reloads as a first run.", h("div", { class: "btn-row" },
        button({ id: "settings-dev-seed", label: "Load sample", kind: "ghost", small: true, onClick: () => go(true) }),
        button({
          id: "settings-dev-reset",
          label: "Reset",
          icon: "trash",
          kind: "danger-ghost",
          small: true,
          onClick: () => inlineConfirm(host, { text: "Erase all dev data in this browser?", confirmLabel: "Erase", idPrefix: "settings-dev-reset", onConfirm: () => go(false) }),
        }),
      ), "settings-dev-reset"),
    ]);
    return group("Developer", [host]);
  }
}
