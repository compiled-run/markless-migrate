// The homepage's menu opens and closes in the tap's own frame, also while the header's own code is still on its way: on a slow phone the
// page is painted about 2 s before that code arrives behind the fonts and pictures. It only shows or hides what is in the page; the header's
// handler then runs for the same tap, writes the same two attributes and adds the rest (the scroll lock, the focus trap, the logos).
export const EARLY_MENU_SCRIPT = `addEventListener("click",function(e){var t=e.target,b=t&&t.closest&&t.closest('[data-toggle="menu"],[data-toggle="close"]'),m=document.getElementById("mobile-menu"),k=document.querySelector('button[data-toggle="menu"]');if(!b||!m||!k)return;var open=b===k&&m.hidden;m.hidden=!open;k.setAttribute("aria-expanded",String(open))},true);`;
