/** Merge cursor pages without duplicating IDs or moving existing rows. */
export function mergeInventoryPages<T extends {id:string}>(current:T[],incoming:T[]):T[]{
 const merged=new Map(current.map(item=>[item.id,item]));
 for(const item of incoming)merged.set(item.id,item);
 return [...merged.values()];
}
export function inventoryNextCursor(cursor:string|null,hasMore:boolean,requested:string|null):string|null{
 return hasMore&&cursor&&cursor!==requested?cursor:null;
}
