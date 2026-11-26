export const styles = `
:host {
  all: initial;
  color-scheme: light dark;
  --canvas: light-dark(#f3f2ed, #15171c);
  --surface: light-dark(#fdfcf8, #1d2027);
  --recess: light-dark(#f4f3ee, #171a20);
  --line: light-dark(#dedbd1, #363b47);
  --ink: light-dark(#242620, #f2f2ee);
  --muted: light-dark(#626357, #b0b4bc);
  --accent: light-dark(#973821, #ff967f);
  --highlight: light-dark(#f9e2d8, #542f2b);
  font: 14px/1.5 system-ui, sans-serif;
  color: var(--ink);
}
*, *::before, *::after { box-sizing: border-box; }
dialog {
  position: fixed;
  inset: 0;
  z-index: 2147483640;
  margin: 0;
  padding: 0;
  border: 0;
  width: 100%;
  height: 100%;
  max-width: none;
  max-height: none;
  overflow: auto;
  overscroll-behavior: contain;
  color: var(--ink);
  background: var(--canvas);
}
:where(h1, h2, h3, p, pre, dl, dd, ol) { margin: 0; }
.shell { max-width: 1176px; margin: 0 auto; padding: 50px 32px 64px; }
.brand { margin-bottom: 24px; font-weight: 700; font-size: 13px; }
header {
  display: flex; align-items: end; justify-content: space-between; gap: 24px;
  border-bottom: 1px solid var(--line); padding-bottom: 26px; margin-bottom: 24px;
}
h1 { font-size: clamp(31px, 5.4vw, 53px); letter-spacing: -.055em; line-height: 1.08; }
.subtitle { margin-top: 8px; color: var(--muted); font-size: 15px; }
.actions { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
button, .editor {
  font: 600 13px/1.3 system-ui, sans-serif;
  color: var(--ink); background: var(--surface); padding: 9px 12px;
  border: 1px solid var(--line); border-radius: 7px; cursor: pointer;
  text-decoration: none; white-space: nowrap;
}
button:hover, .editor:hover { background: var(--recess); }
button.primary { background: var(--ink); color: var(--surface); border-color: var(--ink); }
:where(button, a, summary, h1):focus-visible { outline: 2px solid var(--accent); outline-offset: 3px; }
.status { flex-basis: 100%; color: var(--accent); }
.status:empty { display: none; }
.grid { display: grid; grid-template-columns: minmax(0, 1fr) minmax(225px, 302px); gap: 16px; align-items: start; }
.column { display: grid; gap: 16px; min-width: 0; }
.card { background: var(--surface); border: 1px solid var(--line); border-radius: 12px; overflow: hidden; }
.card-head { padding: 17px 19px; border-bottom: 1px solid var(--line); }
.reason-kind { color: var(--accent); font-weight: 700; font-size: 12px; margin-bottom: 4px; }
h2 { font-size: 15px; font-weight: 730; }
h3 { font-size: 13px; }
.reason-title { font-size: clamp(17px, 3vw, 22px); letter-spacing: -.025em; overflow-wrap: anywhere; }
.content { padding: 15px 19px; }
.details { border-top: 1px solid var(--line); }
summary { padding: 12px 19px; cursor: pointer; font-weight: 650; }
summary::marker { color: var(--muted); }
a { color: var(--accent); text-underline-offset: 3px; }
.source-head {
  display: flex; flex-wrap: wrap; align-items: center; gap: 8px;
  justify-content: space-between; padding: 12px 19px; color: var(--muted);
}
.mono, code, pre, .location { font-family: ui-monospace, SFMono-Regular, Consolas, monospace; font-size: 12px; }
.location { overflow-wrap: anywhere; }
.source { overflow: auto; background: var(--recess); border-block: 1px solid var(--line); padding-block: 8px; }
.source div { display: grid; grid-template-columns: 46px minmax(max-content, 1fr); min-height: 25px; align-items: center; }
.source .selected { background: var(--highlight); box-shadow: inset 3px 0 var(--accent); }
.lineno { color: var(--muted); padding-right: 12px; text-align: right; user-select: none; }
.source code { white-space: pre; padding-right: 18px; }
pre { overflow-wrap: anywhere; white-space: pre-wrap; }
.fields { color: var(--ink); background: var(--recess); border-top: 1px solid var(--line); }
.meta { display: grid; gap: 13px; padding: 16px 19px; }
.meta dt { color: var(--muted); font-size: 12px; margin-bottom: 3px; }
.meta dd { overflow-wrap: anywhere; font-weight: 560; }
.meta pre {
  font-weight: 400; padding: 9px 11px; background: var(--recess); border-radius: 6px;
}
.stack { list-style: none; padding: 0 19px 12px; }
.stack li { display: grid; gap: 2px; padding: 8px 0; border-bottom: 1px solid var(--line); overflow-wrap: anywhere; }
.stack li:last-child { border: 0; }
.stack-name { font-weight: 600; }
.stack .location { color: var(--muted); }
.stack details { margin: -8px 0; }
.stack summary { padding: 8px 0; font-size: 13px; }
.stack details .stack { padding: 0 0 2px 14px; }
.messages { list-style: none; padding: 0 19px 12px; }
.messages li { padding: 8px 0; border-bottom: 1px solid var(--line); }
.messages li:last-child { border: 0; }
.messages p { color: var(--muted); font-size: 12px; overflow-wrap: anywhere; }
@media (max-width: 700px) {
  .shell { padding: 24px 14px 44px; }
  .brand { margin-bottom: 18px; }
  header { align-items: start; flex-direction: column; gap: 15px; padding-bottom: 19px; margin-bottom: 15px; }
  .grid { grid-template-columns: minmax(0, 1fr); gap: 12px; }
  .column { gap: 12px; }
  .card-head, .content { padding-inline: 13px; }
}
`
