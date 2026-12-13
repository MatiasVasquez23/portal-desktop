// Portal no usa el almacenamiento en servidor de IPTVnator: este módulo existe solo para que el servidor arranque.
module.exports = function Unavailable() { throw new Error('server storage is not available in Portal'); };
