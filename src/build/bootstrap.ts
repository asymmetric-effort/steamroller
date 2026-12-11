/**
 * @module build/bootstrap
 * @description Generates the bootstrap IIFE that processes stream parts
 * as they arrive. The bootstrap runs before any application code and
 * removes the upgrade message before first paint.
 */

/**
 * Generate the bootstrap IIFE script.
 *
 * The bootstrap:
 * 1. Runs before any application code
 * 2. Processes stream parts in arrival order
 * 3. Removes the upgrade message from the DOM before first paint
 * 4. Has no module imports or external dependencies
 *
 * @returns The bootstrap script as a string (IIFE).
 */
export const generateBootstrap = (): string => {
  return `(function(){
"use strict";
var __sr_parts=[];
var __sr_index=0;
var __sr_ready=false;

function __sr_exec(code){
  if(typeof code==="string"&&code.length>0){
    try{(0,eval)(code);}catch(e){console.error("[steamroller] Error in part "+__sr_index+":",e);}
  }
  __sr_index++;
}

function __sr_removeUpgrade(){
  var el=document.querySelector("[data-steamroller-upgrade]");
  if(el&&el.parentNode){el.parentNode.removeChild(el);}
  var ns=document.querySelectorAll("noscript");
  for(var i=0;i<ns.length;i++){if(ns[i].parentNode)ns[i].parentNode.removeChild(ns[i]);}
}

window.__sr_push=function(code){
  __sr_parts.push(code);
  if(!__sr_ready){__sr_ready=true;__sr_removeUpgrade();}
  __sr_exec(code);
};

window.__sr_init=true;
})();`;
};

/**
 * Verify that a string is a valid IIFE structure.
 * Returns true if the script starts with `(function` and ends with `)();` or similar.
 */
export const isValidIIFE = (script: string): boolean => {
  const trimmed = script.trim();
  return (
    trimmed.startsWith("(function") &&
    (trimmed.endsWith("})();") || trimmed.endsWith("})()"))
  );
};
