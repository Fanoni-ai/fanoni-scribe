import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useState, useCallback, useEffect, useRef, useMemo } from 'react';
const TWEAKS_STYLE = `
  .twk-panel{position:fixed;right:16px;bottom:16px;z-index:2147483646;width:280px;
    max-height:calc(100vh - 32px);display:flex;flex-direction:column;
    background:rgba(250,249,247,.78);color:#29261b;
    -webkit-backdrop-filter:blur(24px) saturate(160%);backdrop-filter:blur(24px) saturate(160%);
    border:.5px solid rgba(255,255,255,.6);border-radius:14px;
    box-shadow:0 1px 0 rgba(255,255,255,.5) inset,0 12px 40px rgba(0,0,0,.18);
    font:11.5px/1.4 ui-sans-serif,system-ui,-apple-system,sans-serif;overflow:hidden}
  .twk-hd{display:flex;align-items:center;justify-content:space-between;
    padding:10px 8px 10px 14px;cursor:move;user-select:none}
  .twk-hd b{font-size:12px;font-weight:600;letter-spacing:.01em}
  .twk-x{appearance:none;border:0;background:transparent;color:rgba(41,38,27,.55);
    width:22px;height:22px;border-radius:6px;cursor:default;font-size:13px;line-height:1}
  .twk-x:hover{background:rgba(0,0,0,.06);color:#29261b}
  .twk-body{padding:2px 14px 14px;display:flex;flex-direction:column;gap:10px;
    overflow-y:auto;overflow-x:hidden;min-height:0}
  .twk-row{display:flex;flex-direction:column;gap:5px}
  .twk-row-h{flex-direction:row;align-items:center;justify-content:space-between;gap:10px}
  .twk-lbl{display:flex;justify-content:space-between;align-items:baseline;color:rgba(41,38,27,.72)}
  .twk-lbl>span:first-child{font-weight:500}
  .twk-val{color:rgba(41,38,27,.5);font-variant-numeric:tabular-nums}
  .twk-sect{font-size:10px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;
    color:rgba(41,38,27,.45);padding:10px 0 0}
  .twk-sect:first-child{padding-top:0}
  .twk-field{appearance:none;box-sizing:border-box;width:100%;min-width:0;height:26px;padding:0 8px;
    border:.5px solid rgba(0,0,0,.1);border-radius:7px;
    background:rgba(255,255,255,.6);color:inherit;font:inherit;outline:none}
  .twk-field:focus{border-color:rgba(0,0,0,.25);background:rgba(255,255,255,.85)}
  .twk-slider{appearance:none;-webkit-appearance:none;width:100%;height:4px;margin:6px 0;
    border-radius:999px;background:rgba(0,0,0,.12);outline:none}
  .twk-slider::-webkit-slider-thumb{-webkit-appearance:none;width:14px;height:14px;border-radius:50%;
    background:#fff;border:.5px solid rgba(0,0,0,.12);box-shadow:0 1px 3px rgba(0,0,0,.2)}
  .twk-seg{position:relative;display:flex;padding:2px;border-radius:8px;
    background:rgba(0,0,0,.06);user-select:none}
  .twk-seg-thumb{position:absolute;top:2px;bottom:2px;border-radius:6px;
    background:rgba(255,255,255,.9);box-shadow:0 1px 2px rgba(0,0,0,.12);
    transition:left .15s cubic-bezier(.3,.7,.4,1),width .15s}
  .twk-seg button{appearance:none;position:relative;z-index:1;flex:1;border:0;
    background:transparent;color:inherit;font:inherit;font-weight:500;min-height:22px;
    border-radius:6px;cursor:default;padding:4px 6px;line-height:1.2}
  .twk-toggle{position:relative;width:32px;height:18px;border:0;border-radius:999px;
    background:rgba(0,0,0,.15);transition:background .15s;cursor:default;padding:0}
  .twk-toggle[data-on="1"]{background:#34c759}
  .twk-toggle i{position:absolute;top:2px;left:2px;width:14px;height:14px;border-radius:50%;
    background:#fff;box-shadow:0 1px 2px rgba(0,0,0,.25);transition:transform .15s;font-style:normal}
  .twk-toggle[data-on="1"] i{transform:translateX(14px)}
  .twk-btn{appearance:none;height:26px;padding:0 12px;border:0;border-radius:7px;
    background:rgba(0,0,0,.78);color:#fff;font:inherit;font-weight:500;cursor:default}
  .twk-btn.secondary{background:rgba(0,0,0,.06);color:inherit}
`;
export function useTweaks(defaults) {
    const [values, setValues] = useState(defaults);
    const setTweak = useCallback((keyOrEdits, val) => {
        const edits = (typeof keyOrEdits === 'object' && keyOrEdits !== null ? keyOrEdits : { [keyOrEdits]: val });
        setValues(prev => ({ ...prev, ...edits }));
        window.parent.postMessage({ type: '__edit_mode_set_keys', edits }, '*');
        window.dispatchEvent(new CustomEvent('tweakchange', { detail: edits }));
    }, []);
    return [values, setTweak];
}
export function TweaksPanel({ title = 'Tweaks', noDeckControls = false, children }) {
    const [open, setOpen] = useState(false);
    const dragRef = useRef(null);
    const offsetRef = useRef({ x: 16, y: 16 });
    const PAD = 16;
    const hasDeckStage = useMemo(() => typeof document !== 'undefined' && !!document.querySelector('deck-stage'), []);
    const [railVisible, setRailVisible] = useState(() => {
        try {
            return localStorage.getItem('deck-stage.railVisible') !== '0';
        }
        catch {
            return true;
        }
    });
    const clampToViewport = useCallback(() => {
        const panel = dragRef.current;
        if (!panel)
            return;
        const w = panel.offsetWidth, h = panel.offsetHeight;
        const maxRight = Math.max(PAD, window.innerWidth - w - PAD);
        const maxBottom = Math.max(PAD, window.innerHeight - h - PAD);
        offsetRef.current = {
            x: Math.min(maxRight, Math.max(PAD, offsetRef.current.x)),
            y: Math.min(maxBottom, Math.max(PAD, offsetRef.current.y)),
        };
        panel.style.right = offsetRef.current.x + 'px';
        panel.style.bottom = offsetRef.current.y + 'px';
    }, []);
    useEffect(() => {
        if (!open)
            return;
        clampToViewport();
        const ro = new ResizeObserver(clampToViewport);
        ro.observe(document.documentElement);
        return () => ro.disconnect();
    }, [open, clampToViewport]);
    useEffect(() => {
        const onMsg = (e) => {
            const t = e?.data?.type;
            if (t === '__activate_edit_mode')
                setOpen(true);
            else if (t === '__deactivate_edit_mode')
                setOpen(false);
        };
        window.addEventListener('message', onMsg);
        window.parent.postMessage({ type: '__edit_mode_available' }, '*');
        return () => window.removeEventListener('message', onMsg);
    }, []);
    const dismiss = () => {
        setOpen(false);
        window.parent.postMessage({ type: '__edit_mode_dismissed' }, '*');
    };
    const onDragStart = (e) => {
        const panel = dragRef.current;
        if (!panel)
            return;
        const r = panel.getBoundingClientRect();
        const sx = e.clientX, sy = e.clientY;
        const startRight = window.innerWidth - r.right;
        const startBottom = window.innerHeight - r.bottom;
        const move = (ev) => {
            offsetRef.current = { x: startRight - (ev.clientX - sx), y: startBottom - (ev.clientY - sy) };
            clampToViewport();
        };
        const up = () => {
            window.removeEventListener('mousemove', move);
            window.removeEventListener('mouseup', up);
        };
        window.addEventListener('mousemove', move);
        window.addEventListener('mouseup', up);
    };
    if (!open)
        return null;
    return (_jsxs(_Fragment, { children: [_jsx("style", { children: TWEAKS_STYLE }), _jsxs("div", { ref: dragRef, className: "twk-panel", style: { right: offsetRef.current.x, bottom: offsetRef.current.y }, children: [_jsxs("div", { className: "twk-hd", onMouseDown: onDragStart, children: [_jsx("b", { children: title }), _jsx("button", { className: "twk-x", onMouseDown: e => e.stopPropagation(), onClick: dismiss, children: "\u2715" })] }), _jsxs("div", { className: "twk-body", children: [children, hasDeckStage && !noDeckControls && (_jsx(TweakSection, { label: "Deck", children: _jsx(TweakToggle, { label: "Thumbnail rail", value: railVisible, onChange: v => { setRailVisible(v); window.postMessage({ type: '__deck_rail_visible', on: v }, '*'); } }) }))] })] })] }));
}
export function TweakSection({ label, children }) {
    return (_jsxs(_Fragment, { children: [_jsx("div", { className: "twk-sect", children: label }), children] }));
}
export function TweakRow({ label, value, children, inline = false }) {
    return (_jsxs("div", { className: inline ? 'twk-row twk-row-h' : 'twk-row', children: [_jsxs("div", { className: "twk-lbl", children: [_jsx("span", { children: label }), value != null && _jsx("span", { className: "twk-val", children: value })] }), children] }));
}
export function TweakSlider({ label, value, min = 0, max = 100, step = 1, unit = '', onChange }) {
    return (_jsx(TweakRow, { label: label, value: `${value}${unit}`, children: _jsx("input", { type: "range", className: "twk-slider", min: min, max: max, step: step, value: value, onChange: e => onChange(Number(e.target.value)) }) }));
}
export function TweakToggle({ label, value, onChange }) {
    return (_jsxs("div", { className: "twk-row twk-row-h", children: [_jsx("div", { className: "twk-lbl", children: _jsx("span", { children: label }) }), _jsx("button", { type: "button", className: "twk-toggle", "data-on": value ? '1' : '0', role: "switch", "aria-checked": !!value, onClick: () => onChange(!value), children: _jsx("i", {}) })] }));
}
export function TweakRadio({ label, value, options, onChange }) {
    const opts = options.map(o => (typeof o === 'object' && o !== null && 'value' in o ? o : { value: o, label: String(o) }));
    const idx = Math.max(0, opts.findIndex(o => o.value === value));
    const n = opts.length;
    const trackRef = useRef(null);
    const [dragging, setDragging] = useState(false);
    const valueRef = useRef(value);
    valueRef.current = value;
    const segAt = (clientX) => {
        const r = trackRef.current.getBoundingClientRect();
        const i = Math.floor(((clientX - r.left - 2) / (r.width - 4)) * n);
        return opts[Math.max(0, Math.min(n - 1, i))].value;
    };
    const onPointerDown = (e) => {
        setDragging(true);
        const v0 = segAt(e.clientX);
        if (v0 !== valueRef.current)
            onChange(v0);
        const move = (ev) => { if (trackRef.current) {
            const v = segAt(ev.clientX);
            if (v !== valueRef.current)
                onChange(v);
        } };
        const up = () => { setDragging(false); window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
        window.addEventListener('pointermove', move);
        window.addEventListener('pointerup', up);
    };
    return (_jsx(TweakRow, { label: label, children: _jsxs("div", { ref: trackRef, role: "radiogroup", onPointerDown: onPointerDown, className: dragging ? 'twk-seg dragging' : 'twk-seg', children: [_jsx("div", { className: "twk-seg-thumb", style: { left: `calc(2px + ${idx} * (100% - 4px) / ${n})`, width: `calc((100% - 4px) / ${n})` } }), opts.map(o => (_jsx("button", { type: "button", role: "radio", "aria-checked": o.value === value, children: o.label }, String(o.value))))] }) }));
}
export function TweakSelect({ label, value, options, onChange }) {
    return (_jsx(TweakRow, { label: label, children: _jsx("select", { className: "twk-field", value: String(value), onChange: e => onChange(e.target.value), children: options.map(o => {
                const v = typeof o === 'object' && o !== null && 'value' in o ? o.value : o;
                const l = typeof o === 'object' && o !== null && 'label' in o ? o.label : String(o);
                return _jsx("option", { value: String(v), children: l }, String(v));
            }) }) }));
}
export function TweakText({ label, value, placeholder, onChange }) {
    return (_jsx(TweakRow, { label: label, children: _jsx("input", { className: "twk-field", type: "text", value: value, placeholder: placeholder, onChange: e => onChange(e.target.value) }) }));
}
export function TweakNumber({ label, value, min, max, step = 1, unit = '', onChange }) {
    const clamp = (n) => {
        if (min != null && n < min)
            return min;
        if (max != null && n > max)
            return max;
        return n;
    };
    return (_jsxs("div", { className: "twk-num", style: { display: 'flex', alignItems: 'center', boxSizing: 'border-box', minWidth: 0, height: 26, padding: '0 0 0 8px', border: '.5px solid rgba(0,0,0,.1)', borderRadius: 7, background: 'rgba(255,255,255,.6)' }, children: [_jsx("span", { style: { fontWeight: 500, color: 'rgba(41,38,27,.6)', paddingRight: 8 }, children: label }), _jsx("input", { type: "number", value: value, min: min, max: max, step: step, onChange: e => onChange(clamp(Number(e.target.value))), style: { flex: 1, minWidth: 0, height: '100%', border: 0, background: 'transparent', fontVariantNumeric: 'tabular-nums', textAlign: 'right', padding: '0 8px 0 0', outline: 'none', color: 'inherit' } }), unit && _jsx("span", { style: { paddingRight: 8, color: 'rgba(41,38,27,.45)' }, children: unit })] }));
}
export function TweakColor({ label, value, options, onChange }) {
    if (!options || !options.length) {
        return (_jsxs("div", { className: "twk-row twk-row-h", children: [_jsx("div", { className: "twk-lbl", children: _jsx("span", { children: label }) }), _jsx("input", { type: "color", style: { appearance: 'none', width: 56, height: 22, border: '.5px solid rgba(0,0,0,.1)', borderRadius: 6, padding: 0, cursor: 'default', flexShrink: 0 }, value: String(value), onChange: e => onChange(e.target.value) })] }));
    }
    const key = (o) => JSON.stringify(o).toLowerCase();
    const cur = key(value);
    return (_jsx(TweakRow, { label: label, children: _jsx("div", { style: { display: 'flex', gap: 6 }, role: "radiogroup", children: options.map((o, i) => {
                const colors = Array.isArray(o) ? o : [o];
                const [hero, ...rest] = colors;
                const on = key(o) === cur;
                return (_jsx("button", { type: "button", role: "radio", "aria-checked": on, "data-on": on ? '1' : '0', title: colors.join(' · '), style: { position: 'relative', appearance: 'none', flex: 1, minWidth: 0, height: 46, padding: 0, border: on ? '1.5px solid rgba(0,0,0,.85)' : '0.5px solid rgba(0,0,0,.12)', borderRadius: 6, overflow: 'hidden', cursor: 'default', background: hero }, onClick: () => onChange(o), children: rest.length > 0 && (_jsx("span", { style: { position: 'absolute', top: 0, bottom: 0, right: 0, width: '34%', display: 'flex', flexDirection: 'column', boxShadow: '-1px 0 0 rgba(0,0,0,.1)' }, children: rest.slice(0, 4).map((c, j) => _jsx("i", { style: { flex: 1, background: c, fontStyle: 'normal' } }, j)) })) }, i));
            }) }) }));
}
export function TweakButton({ label, onClick, secondary = false }) {
    return (_jsx("button", { type: "button", className: secondary ? 'twk-btn secondary' : 'twk-btn', onClick: onClick, children: label }));
}
