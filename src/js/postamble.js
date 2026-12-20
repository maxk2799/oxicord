// Oxicord postamble. Runs right after the Vencord bundle.
(() => {
    "use strict";
    const ox = window.__oxicord;
    if (!ox) return;
    const CORE_CSS = __VENCORD_CSS__;

    // Chromium (Windows) runs this before the page has a root element; WebKit creates it first. Wait for it.
    const onRoot = fn => {
        if (document.documentElement) return fn();
        const mo = new MutationObserver(() => {
            if (!document.documentElement) return;
            mo.disconnect();
            fn();
        });
        mo.observe(document, { childList: true });
    };

    // Vencord's plain web build expects its host to supply the core stylesheet
    // (the extension passes a URL; nothing does here), so fill it in directly.
    const fillCoreCss = () => {
        let el = document.getElementById("vencord-css-core");
        if (!el) {
            el = document.createElement("style");
            el.id = "vencord-css-core";
            document.documentElement.append(el);
        }
        if (!el.textContent) el.textContent = CORE_CSS;
    };

    // The web build's QuickCSS editor is a popup that loads Monaco from an
    // extension URL, which doesn't exist here. Provide a small in-page editor.
    const installEditor = () => {
        const native = window.VencordNative;
        if (!native?.quickCss) return;
        let panel = null;
        native.quickCss.openEditor = async () => {
            if (panel) return panel.querySelector("textarea").focus();
            panel = document.createElement("div");
            panel.style.cssText =
                "position:fixed;right:24px;bottom:24px;width:min(560px,80vw);height:min(420px,70vh);" +
                "z-index:2147483647;display:flex;flex-direction:column;background:#1e1f22;color:#dbdee1;" +
                "border:1px solid #3f4147;border-radius:8px;box-shadow:0 8px 32px rgba(0,0,0,.5);overflow:hidden;" +
                "resize:both;font:13px system-ui";
            const bar = document.createElement("div");
            bar.style.cssText =
                "display:flex;align-items:center;justify-content:space-between;padding:6px 10px;background:#2b2d31;cursor:move;user-select:none";
            bar.textContent = "QuickCSS";
            const close = document.createElement("button");
            close.textContent = "Close";
            close.style.cssText = "background:none;border:0;color:inherit;cursor:pointer;font:inherit";
            bar.append(close);
            const area = document.createElement("textarea");
            area.spellcheck = false;
            area.style.cssText =
                "flex:1;resize:none;border:0;outline:0;padding:10px;background:transparent;color:inherit;" +
                "font:12px ui-monospace,Menlo,Consolas,monospace;tab-size:4;white-space:pre";
            area.value = await native.quickCss.get();
            let timer = 0;
            area.addEventListener("input", () => {
                clearTimeout(timer);
                timer = setTimeout(() => native.quickCss.set(area.value), 250);
            });
            area.addEventListener("keydown", e => {
                e.stopPropagation();
                if (e.key !== "Tab") return;
                e.preventDefault();
                area.setRangeText("    ", area.selectionStart, area.selectionEnd, "end");
                area.dispatchEvent(new Event("input"));
            });
            close.addEventListener("click", () => {
                clearTimeout(timer);
                native.quickCss.set(area.value);
                panel.remove();
                panel = null;
            });
            bar.addEventListener("pointerdown", e => {
                if (e.target === close) return;
                const rect = panel.getBoundingClientRect();
                const dx = e.clientX - rect.left;
                const dy = e.clientY - rect.top;
                const move = ev => {
                    panel.style.left = `${Math.max(0, ev.clientX - dx)}px`;
                    panel.style.top = `${Math.max(0, ev.clientY - dy)}px`;
                    panel.style.right = panel.style.bottom = "auto";
                };
                const up = () => {
                    removeEventListener("pointermove", move);
                    removeEventListener("pointerup", up);
                };
                addEventListener("pointermove", move);
                addEventListener("pointerup", up);
            });
            panel.append(bar, area);
            document.body.append(panel);
            area.focus();
        };
    };

    // The built-in glass skin. It goes in first so Vencord themes and QuickCSS,
    // which load later, can still override it.
    const skin = document.createElement("style");
    skin.id = "oxicord-skin";
    skin.textContent = __OXICORD_SKIN_CSS__;
    onRoot(() => document.documentElement.append(skin));
    // An attribute, not a class: Discord rewrites the class list as it boots.
    onRoot(() => {
        document.documentElement.toggleAttribute("data-ox-glass", __OXICORD_SKIN_ON__);
        document.documentElement.toggleAttribute("data-ox-inset", __OXICORD_INSET__);
    });

    // Discord takes a couple of seconds to boot, and its own loading screen is
    // invisible on a see-through window. Show the finished dark glass with a
    // quiet spinner straight away, and lift it once the app has drawn.
    const splash = document.createElement("div");
    splash.id = "oxicord-splash";
    splash.innerHTML = "<i></i>";
    onRoot(() => document.documentElement.append(splash));
    const booted = () =>
        document.querySelector('nav[class*="guilds_"]') ||
        (/^\/(login|register|invite|oauth2|verify|reset)/.test(location.pathname) &&
            document.querySelector("#app-mount form"));
    const lift = () => {
        watcher.disconnect();
        clearTimeout(giveUp);
        ox.post({ t: "interactive", ms: Math.round(performance.now() - ox.t0) });
        // Those pages are hidden from the sidebar, so don't reopen on one.
        if (/^\/(quest-home|shop|store)\b/.test(location.pathname)) {
            history.pushState(null, "", "/channels/@me");
            dispatchEvent(new PopStateEvent("popstate"));
        }
        splash.classList.add("done");
        setTimeout(() => splash.remove(), 220);
        setTimeout(enableVoice, 1500);
        trackPanels();
        probeSoon();
    };

    // Keep --ox-panels (see skin.css) equal to the space the floating profile panel takes at the bottom of the
    // sidebar, so the server list ends just above it. Discord can replace the panel, so re-attach when it does.
    const trackPanels = () => {
        let seen = null;
        const sizer = new ResizeObserver(() => {
            if (!seen?.isConnected) return;
            const sidebar = seen.offsetParent?.getBoundingClientRect();
            const panel = seen.getBoundingClientRect();
            if (!sidebar || !panel.height) return;
            const space = Math.round(sidebar.bottom - panel.top + 8);
            document.documentElement.style.setProperty("--ox-panels", `${space}px`);
        });
        const attach = () => {
            const el = document.querySelector('section[class*="panels_"]');
            if (!el || el === seen) return;
            if (seen) sizer.unobserve(seen);
            seen = el;
            sizer.observe(el);
        };
        attach();
        setInterval(attach, 2000);
    };

    // Discord's web client keeps its audio engine off (and shows you muted) until it has asked the browser for
    // the microphone, which it only does once you click unmute or join a call. The desktop app has it on from the
    // start. This app always grants the microphone, so switch the engine on at launch like the desktop app; your
    // own mute setting is kept. (It opens the microphone for a moment to check it, then closes it.)
    const enableVoice = () => {
        try {
            const W = window.Vencord?.Webpack;
            const store = W?.findStore?.("MediaEngineStore");
            const audio = W?.findByProps?.("enable", "isNotSupported", "trackToggleSelfMute");
            if (!document.querySelector('nav[class*="guilds_"]')) return; // signed out
            if (!store || !audio || store.isEnabled() || !store.isSupported()) return;
            audio.enable(false).catch(() => {});
        } catch {}
    };
    const watcher = new MutationObserver(() => booted() && lift());
    watcher.observe(document, { childList: true, subtree: true });
    const giveUp = setTimeout(lift, 15000);

    // With no native title strip, Discord's top bar moves the window: drag on
    // its empty space, double-click to zoom. Its buttons keep working.
    if (__OXICORD_INSET__) {
        document.addEventListener(
            "mousedown",
            e => {
                if (e.button !== 0 || e.clientY > 44 || !(e.target instanceof Element)) return;
                const bar = e.target.closest('div[class^="bar_"]');
                if (!bar || !bar.querySelector(':scope > [class^="title_"]')) return;
                if (e.target.closest('button, a, input, [role="button"], [class*="leading_"], [class*="trailing_"]')) return;
                e.preventDefault();
                ox.post({ t: e.detail >= 2 ? "zoom-window" : "drag" });
            },
            true
        );
    }

    // The update button, in the top bar beside Discord's inbox and help buttons. The app asks downloads.maxk.net
    // which version it offers and passes the answer here. With a newer one out the button turns into a green
    // "Update" pill that opens the site; otherwise pressing it checks again and says the result for a moment.
    const updateUi = (() => {
        let info = null;
        let flash = "";
        let flashTimer = 0;
        let btn = null;
        const ICON =
            '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none">' +
            '<path fill="currentColor" fill-rule="evenodd" clip-rule="evenodd" d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm1 5a1 1 0 1 0-2 0v6.59l-2.3-2.3a1 1 0 0 0-1.4 1.42l4 4a1 1 0 0 0 1.4 0l4-4a1 1 0 0 0-1.4-1.42L13 13.6V7Z"/></svg>';
        const render = () => {
            if (!btn) return;
            const available = !!info?.available;
            btn.dataset.available = available ? "1" : "";
            btn.title = available
                ? `Oxicord ${info.latest} is out (you have ${info.current}). Click to download it.`
                : info?.reached
                  ? `Oxicord ${info.current} is up to date. Click to check again.`
                  : `Oxicord ${ox.version}. Click to check for updates.`;
            btn.setAttribute("aria-label", available ? `Update Oxicord to ${info.latest}` : "Check for Oxicord updates");
            const text = available ? "Update" : flash;
            btn.innerHTML = ICON + (text ? `<span>${text}</span>` : "");
        };
        const place = () => {
            const trailing = document.querySelector('div[class^="bar_"] > [class*="trailing_"]');
            if (!trailing || (btn && trailing.contains(btn))) return;
            const looks = trailing.querySelector('[role="button"]')?.className ?? "";
            btn = document.createElement("div");
            btn.id = "oxicord-update";
            btn.className = looks;
            btn.setAttribute("role", "button");
            btn.tabIndex = 0;
            btn.addEventListener("click", () => {
                if (info?.available) return ox.post({ t: "update-open" });
                flash = "Checking…";
                render();
                ox.post({ t: "update-check" });
            });
            btn.addEventListener("keydown", e => (e.key === "Enter" || e.key === " ") && btn.click());
            trailing.prepend(btn);
            render();
        };
        Object.defineProperty(window, "__oxicordUpdate", {
            value: next => {
                const wasChecking = flash === "Checking…";
                info = next;
                if (wasChecking) {
                    flash = next.available ? "" : next.reached ? "Up to date" : "Couldn't check";
                    clearTimeout(flashTimer);
                    flashTimer = setTimeout(() => ((flash = ""), render()), 2500);
                }
                render();
            },
        });
        return { place };
    })();
    // Discord redraws its top bar now and then; put the button back when it does.
    setInterval(updateUi.place, 1000);

    installEditor();

    // Registered after Vencord's own DOMContentLoaded listener, so its style
    // root is already attached by the time this runs.
    document.addEventListener(
        "DOMContentLoaded",
        () => {
            fillCoreCss();
            const v = window.Vencord;
            ox.post({
                t: "ready",
                vencord: typeof v === "object" && v !== null,
                plugins: v?.Plugins?.plugins ? Object.keys(v.Plugins.plugins).length : 0,
                css: (document.getElementById("vencord-css-core")?.textContent ?? "").length,
                skin: document.documentElement.hasAttribute("data-ox-glass"),
                ms: Math.round(performance.now() - ox.t0),
            });
        },
        { once: true }
    );

    // A second look once Discord itself has booted: is the skin really applied? Timed from when Discord is up (or
    // gave up on), not from launch, so a slow machine is checked once it has finished loading rather than halfway.
    const loaded = new Promise(r =>
        document.readyState === "loading" ? document.addEventListener("DOMContentLoaded", r, { once: true }) : r()
    );
    let probed = false;
    const probeSoon = () => {
        if (probed) return;
        probed = true;
        loaded.then(() => setTimeout(probe, 3000));
    };
    const probe = () => {
        const root = document.documentElement;
        const cs = getComputedStyle(root);
        ox.post({
            t: "probe",
            vencord: typeof window.Vencord === "object" && window.Vencord !== null,
            plugins: window.Vencord?.Plugins?.plugins ? Object.keys(window.Vencord.Plugins.plugins).length : 0,
            core: (document.getElementById("vencord-css-core")?.textContent ?? "").length,
            skin: root.hasAttribute("data-ox-glass"),
            classes: root.className,
            sidebar: cs.getPropertyValue("--background-base-lower").trim(),
            pageBg: cs.backgroundColor,
            bodyBg: getComputedStyle(document.body).backgroundColor,
            title: document.title,
            path: location.pathname.split("/").slice(0, 2).join("/"),
        });
    };
})();
