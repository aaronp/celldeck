// Present mode: enter/exit, HUD, presenter chrome and controls.
import { freezeScene } from '../core.js';
import { $ } from './dom.js';
import { safeHtml } from './richtext.js';
import { resize } from './stage.js';
import { app, render, setParams, setScene } from './state.js';
import { goToView, setRecording, stepView, toggleNavMode } from './views.js';

export function enterPresent() {
  setRecording(false);
  app.presentStash = { scene: freezeScene(app.scene, app.rt), cam: { ...app.cam }, past: app.past, future: app.future };
  app.past = []; app.future = [];
  app.mode = 'present'; app.pick = null; app.selection = null;
  $('app').classList.add('present');
  setParams({ present: '' });
  document.documentElement.requestFullscreen?.().catch(() => {});
  if (app.views.length) goToView((app.views.find((v) => v.id === app.activeViewId) ?? app.views[0]).id);
  render();
  resize();
}
export function exitPresent() {
  if (app.mode !== 'present') return;
  app.mode = 'edit';
  app.build = null;
  app.packets = []; // a chain set off while presenting never lands on the edit stage
  $('app').classList.remove('present');
  setParams({ present: null });
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  const st = app.presentStash;
  app.presentStash = null;
  setScene(st.scene, { history: false });
  app.past = st.past; app.future = st.future; // present-mode deletions and messages never reach the edit history
  app.cam = st.cam;
  render();
  resize();
}
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && app.mode === 'present') exitPresent(); });
/** Present mode's HUD, top bar and footer notes. */
export function renderPresenterChrome(ix) {
  const hudOn = app.mode === 'present';
  $('hud').hidden = !hudOn; $('ptop').hidden = !hudOn;
  // Footer notes: the clicked element's; otherwise (nothing clicked, or it has no shown notes) the slide's.
  const shown = (x) => (x?.showDescription && x.description ? x : null);
  const clicked = hudOn && app.selection?.kind === 'element' ? shown(ix.elements.get(app.selection.id)) : null;
  const note = hudOn ? clicked ?? shown(app.scene.stage) : null;
  $('pdesc').hidden = !note;
  $('pdesc').replaceChildren(...(clicked?.label ? [Object.assign(document.createElement('h3'), { textContent: clicked.label })] : []), ...(note ? [safeHtml(note.description)] : []));
  $('pcap').hidden = !hudOn || !app.caption.length;
  $('pcap').replaceChildren(...(hudOn ? app.caption : []).map((c) => {
    const li = document.createElement('li');
    li.append(Object.assign(document.createElement('b'), { textContent: c.label }), `: ${c.steps.join(' · ')}`);
    return li;
  }));
  if (!hudOn) return;
  const active = app.views.find((v) => v.id === app.activeViewId);
  const i = app.views.findIndex((v) => v.id === app.activeViewId);
  const b = app.build, to = b && app.views.find((v) => v.id === b.toId);
  const nP = active?.presses?.length ?? 0;
  $('hudPos').textContent = !app.views.length ? 'No saved views'
    : b ? `${i + 1} → ${i + 2} / ${app.views.length} · ${to.name} · step ${b.i + 1} of ${b.steps.length}`
    : `${i + 1} / ${app.views.length} · ${active?.name ?? ''}${nP ? ` · press ${app.pressAt} of ${nP}` : ''}`;
  $('prev').disabled = i <= 0 && !b && !app.pressAt;
  $('next').disabled = !b && app.pressAt >= nP && (i < 0 ? !app.views.length : i >= app.views.length - 1);
  const step = app.navMode === 'step';
  $('navMode').textContent = step ? 'Step' : 'Jump';
  $('navMode').title = step ? '→ adds one element at a time. Click to jump straight to each view.' : '→ jumps straight to the next view. Click to add one element at a time.';
  $('navMode').setAttribute('aria-label', `Navigation: ${step ? 'step through each element' : 'jump between views'}. Click to switch.`);
}
// In present mode on a custom-coloured slide, the floating controls (notes, HUD, view strip, share/exit, messages)
// take the slide's backdrop and matching ink instead of the theme's panel colours.
let chromeKey = '';
export function paintPresentChrome(look) {
  const vars = look ? (() => {
    const rgb = `rgb(${look.bg.map((v) => Math.round(v * 255)).join(' ')})`;
    return { '--surface': rgb, '--surface-2': `color-mix(in srgb, ${rgb} 88%, ${look.ink.fg})`, '--fg': look.ink.fg, '--muted': look.ink.muted, '--accent': look.ink.accent, '--line': `color-mix(in srgb, ${look.ink.fg} 22%, ${rgb})` };
  })() : {};
  const key = JSON.stringify(vars);
  if (key === chromeKey) return;
  chromeKey = key;
  const el = $('stage');
  for (const k of ['--surface', '--surface-2', '--fg', '--muted', '--accent', '--line']) el.style.removeProperty(k);
  for (const [k, v] of Object.entries(vars)) el.style.setProperty(k, v);
}
$('present').addEventListener('click', enterPresent);
$('exit').addEventListener('click', exitPresent);
// The address bar already tracks ?src, ?view and ?present, so the current URL is the share link.
$('share').addEventListener('click', async () => {
  const url = location.href;
  // Without ?src the deck lives in this browser only, so the link reopens it here but not for anyone else.
  const note = new URLSearchParams(location.search).has('src') || location.hash.startsWith('#deck=') ? 'Link copied' : 'Copied · this browser only';
  try { await navigator.clipboard.writeText(url); } catch { prompt('Copy this link:', url); return; }
  $('shareTxt').textContent = note;
  clearTimeout($('share').t); $('share').t = setTimeout(() => { $('shareTxt').textContent = 'Share'; }, 2000);
});
$('prev').addEventListener('click', () => stepView(-1));
$('navMode').addEventListener('click', toggleNavMode);
$('next').addEventListener('click', () => stepView(1));
