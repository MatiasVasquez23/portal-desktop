# Servidor de Portal (preparado, sin activar)

`portal/index.ts` es la nueva versión de la función `portal` de Supabase para el rediseño Portal Cine.
Todavía no está publicada: se activa junto con la próxima versión de las apps.

Qué agrega:
- Guarda por tarjeta: imagen (enlace https), sección, descripción, forma y si se ve el nombre.
- Guarda la lista de secciones y los datos de la tarjeta IPTV.
- `POST ?image=1` (solo el dueño): sube una foto al almacenamiento gratis de Supabase y devuelve su enlace.
- Si publica un aparato con la versión anterior, se mantienen los datos nuevos que ya estaban.

Para activarla hace falta crear el depósito público `portal-img` en Supabase Storage (gratis) y publicar la función.
