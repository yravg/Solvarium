export function tipAnchorVisible(el:Element) {
  if(!el.isConnected || !el.getClientRects().length || el.closest('[inert],[aria-hidden="true"]'))return false;
  const dialogs=document.querySelectorAll('[aria-modal="true"],dialog[open]');
  for(let i=dialogs.length-1;i>=0;i--){
    const modal=dialogs[i];
    if(modal.getClientRects().length && !modal.closest('[aria-hidden="true"]'))return modal.contains(el);
  }
  return true;
}

export function watchTip(el:Element,hide:()=>void){
  const observer=new MutationObserver(()=>{
    if(!tipAnchorVisible(el))hide();
  });
  observer.observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['aria-modal','aria-hidden','inert','hidden','open']});
  return observer;
}
