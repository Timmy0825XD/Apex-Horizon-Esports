# Autocomplete

Los campos que piden **datos que el bot ya almacena**, o una **opción específica de una lista viva**, son autocomplete. El usuario elige por **nombre**. No memoriza IDs internos. No puede mandar un string inventado y que el bot lo acepte como si existiera.

Ejemplo: ver la config de un torneo → el campo torneo lista los torneos **creados en ese servidor**, no un texto libre.

## Cuándo qué

| Tipo Discord | Cuándo |
|---|---|
| **Autocomplete** | Lista viva desde el almacén (torneos, partidos, grupos del bracket, …) |
| **Choice** | Enumeración **fija en código**, corta (`1vs1`…`5vs5`, duraciones de ban) |
| **STRING libre** | El humano inventa el valor (nota, reason, link, remark libre) |
| USER / ROLE / CHANNEL | Pickers nativos de Discord; no se sustituyen por autocomplete |

El autocomplete vive **dentro de la carpeta del comando** que lo usa. Ver [structure.md](structure.md).

Filtro: se busca por nombre. El valor que Discord envía al comando es el identificador interno; lo que se **enseña** es el nombre.

Ámbito: solo entidades de **ese servidor** (y de ese torneo, si el campo es de un torneo). Nada se mezcla entre gremios, **salvo** el archivo global de sheets: `/sheet get` `name` lista copias de **todo el bot** (se enseña nombre · servidor). `/team info`, `/team list`, `/tournament role`, `/tournament validate`, `/tournament report` y `/tournament salary` `tournament` listan los torneos **de ese servidor**. `/tournament role` `id_header` lista solo las columnas de Discord ID del formato de **ese** torneo (`1vs1` = 1, `2vs2` = 2, …). `/room create` `group` y `round` listan los grupos y las rondas del torneo ya elegido. `/schedule show` `match` lista los schedules del servidor cuyo torneo sigue existiendo (`[Done|Pending|Overdue] lado vs lado (fecha)`). `/schedule refresh` `match` lista solo los que todavía se pueden refrescar: hora UTC futura, sin resultado y con el ticket abierto (`lado vs lado | torneo | fecha UTC`). `tour` lista los torneos de ese servidor. `filter` es Choice. `user` es el picker de usuario.

## Relacionado

- Catálogo (qué campo es Autocomplete vs Choice): [../commands/_index.md](../commands/_index.md)
- UI al mostrar la entidad elegida: [discord-ui.md](discord-ui.md)
