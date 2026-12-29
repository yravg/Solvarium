export function toastId(list: ReadonlyArray<{id?:string}> = [], now:number) {
  const ids=new Set(list.map(item=>item?.id));
  const prefix='toast:'+now+':';
  let suffix=list.length;
  while(ids.has(prefix+suffix))suffix++;
  return prefix+suffix;
}
