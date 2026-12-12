// Un solo origen para los scripts anti-publicidad: src/block.js y src/guard.js.
// Cada mejora que se haga ahí se copia a iPhone y a Android con:  node tools/sync-scripts.js
const fs = require('fs'), path = require('path');
const B = require('../src/block.js');
const root = path.join(__dirname, '..');

// iPhone
const raw = s => { if (s.includes('"""#')) throw new Error('script con """#'); return '#"""\n' + s + '\n"""#'; };
fs.writeFileSync(path.join(root, 'ios/Portal/Scripts.swift'),
  'import Foundation\n\n// GENERADO por tools/sync-scripts.js — no editar a mano.\nenum Scripts {\n'
  + '    static let shim = #"""\nwindow.PortalLearn={h:function(h){try{window.webkit.messageHandlers.learn.postMessage(String(h))}catch(e){}},s:function(s){try{window.webkit.messageHandlers.hide.postMessage(String(s))}catch(e){}}};\n"""#\n'
  + '    static let top = ' + raw(B.guardScript([], [])) + '\n'
  + '    static let frame = ' + raw(B.frameScript()) + '\n'
  + '    static let frameGuard = #"""\nif(window.top!==window){window.alert=function(){};window.confirm=function(){return false};window.prompt=function(){return null};window.open=function(){return null};}\n"""#\n}\n');

// Android: la constante EXTRA de Guard.java
const gj = path.join('/root/rollback54/src/cl/madeby/webtv/Guard.java');
if (fs.existsSync(gj)) {
  const jx = B.extraScript().replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '');
  const lines = fs.readFileSync(gj, 'utf8').split('\n');
  const i = lines.findIndex(l => l.startsWith('    private static final String EXTRA = '));
  if (i >= 0) { lines[i] = '    private static final String EXTRA = "' + jx + '";'; fs.writeFileSync(gj, lines.join('\n')); }
}
console.log('listo');
