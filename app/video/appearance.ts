export function styleEditor(html: string) {
  const css = `<style>
body{background:#f8f6f1;color:#282422}
header{background:#fffefa;border-color:#e4ddd5;height:74px}
header strong{font:bold 36px Georgia;letter-spacing:-2.7px}
header small{letter-spacing:2px;font-weight:600;font-size:10px;color:#76293a}
main{max-width:1140px;grid-template-columns:minmax(0,1fr) 336px}
aside,section{border:1px solid #e4ddd5;padding:22px;background:white;border-radius:20px}
aside>b{font:normal 29px Georgia;letter-spacing:-1px}
section{padding:12px}
#movie{max-height:calc(100dvh - 244px);border-radius:12px}
#art{background:#faf3f3;border-color:#b77a86;color:#76293a;padding:20px 8px;margin:10px 0 24px}
#export{background:#76293a!important;padding:13px 20px}
output{color:#76293a;background:#faf3f3;padding:3px 6px;border-radius:6px}
button{padding:10px 14px}
button:hover,#art:hover{background:#f8eeee;border-color:#b77a86}
input{accent-color:#76293a}
label{font-size:13px;font-weight:600}
#admin2{border-top:1px solid #e4ddd5;padding-top:16px;margin-top:6px}
#play{min-width:94px}
section .row{margin:8px 0}
footer{padding:0 4px 4px;font-variant-numeric:tabular-nums}
@media(max-width:760px){main{display:block}header{height:64px}section{margin-bottom:12px;top:0;padding:8px}#movie{max-height:35dvh}footer button,#play{font-size:12px;padding:8px}footer{gap:4px}aside{padding:18px}}
</style>`;
  return html.replace(/ICED LATTE\s*\/\s*01/gi, "WHITE OVERSIZED T-SHIRT  /  V001").replace("</style>", "</style>" + css);
}
