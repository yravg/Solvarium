export function modePreview(modes:string[],notify:()=>void){
  let preview:string|null=null;
  let override:(()=>void)|null=null;
  return {
    header:(header:Record<string,any>)=>preview?{...header,mode:preview,simple:false}:header,
    previewing:()=>!!preview,
    previewMode(mode:string|null,onOverride:(()=>void)|null=null){
      const previous=preview;
      preview=mode && modes.includes(mode)?mode:null;
      override=preview?onOverride:null;
      if(previous!==preview)notify();
    },
    manual(patch:Record<string,any>){
      if(!preview || !(modes.includes(patch.mode)||patch.simple===true))return patch;
      preview=null;
      override?.();
      override=null;
      return patch.simple==null?{...patch,simple:false}:patch;
    }
  };
}
