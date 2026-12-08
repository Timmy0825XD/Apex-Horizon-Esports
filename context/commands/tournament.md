# Tournament

Reglas de producto: [../product/overview.md](../product/overview.md). Bracket: [../domains/bracket-rooms.md](../domains/bracket-rooms.md). Hojas almacenadas: [../domains/sheet.md](../domains/sheet.md).

## `/tournament add`

**Para qué:** Registrar un torneo operable. Admin u Organiser. Requiere `/settings set`.

| Campo | Tipo | Obligatorio | Uso |
|---|---|---|---|
| name | STRING | Sí | Nombre visible |
| id | STRING | Sí | Identidad del torneo en el bracket |
| key | STRING | Sí | Clave del bracket (se guarda cifrada) |
| sheet_link | STRING | Sí | Hoja de participantes |
| admin_role | ROLE | Sí | Organizer de *este* torneo |
| helper_role | ROLE | Sí | Helper de *este* torneo |
| attendance_channel | CHANNEL | Sí | Embeds de asistencia |
| transcript_channel | CHANNEL | Sí | HTML al cerrar por score |
| rules_channel | CHANNEL | Sí | Reglamento |
| deadline_channel | CHANNEL | Sí | Deadlines / info |
| result_channel | CHANNEL | Sí | `/schedule results add` |
| closed_ticket_category | CHANNEL (categoría) | Sí | Tickets cerrados |
| ticket_open_category_1 | CHANNEL (categoría) | Sí | Primera cola de tickets |
| ticket_open_category_2 | CHANNEL (categoría) | Sí | Desborde |
| close_ticket_category_2 | CHANNEL (categoría) | No | Desborde de cerrados |
| ticket_open_category_3 | CHANNEL (categoría) | No | Desborde |
| ticket_open_category_4 | CHANNEL (categoría) | No | Desborde |
| events_links | CHANNEL | No | Publicación de YouTube |

Valida bracket + layout de la hoja. Cada jugador tiene **5** columnas (tag, Discord ID, in-game name, in-game ID, Current Title). Detecta formato (`1vs1`…`5vs5`) y cuántos campos extra hay al final. En `1vs1` el tag del capitán es el nombre de Challonge; en `2vs2`, `3vs3`, `4vs4` y `5vs5` la primera columna es el equipo. La hoja tiene que ser **visible con el link**. Cruza cada in-game ID (ignorando espacios y caracteres invisibles) con la [lista oficial de baneados](https://docs.google.com/spreadsheets/d/17Xv8rF_UmKslmd_MBGiBf610xb2YleQJHivoc-6JqYU/edit?usp=sharing): si hay **uno o más**, **no** registra el torneo y lista quiénes son. **Copia la sheet a la BD** (`format` + `additionalFieldCount`). Máximo 4 torneos activos. Auto-room nace **apagado**; solo lo enciende `/room auto`. Audita.

## `/tournament edit`

**Para qué:** Parchear el mundo del torneo. Admin u Organiser. Mismos campos que add (excepto `id` de alta): `id` (autocomplete, obligatorio) + el resto opcional. No toca auto-room. Si cambia `sheet_link`, la copia almacenada se **reemplaza** y se vuelve a cruzar la lista oficial de IDs baneados (si hay coincidencias, no se aplica el cambio). Audita.

## `/tournament refresh`

**Para qué:** Volver a leer la Google Sheet del torneo (mismo `sheet_link`) y **reemplazar la copia almacenada**. Tickets (`/room`, auto-room) y schedules leen esa copia, no Google: sin refresh, un cambio en la hoja (p. ej. otro capitán) no llega a ellos. Admin u Organiser. `id` (autocomplete, obligatorio).

Cruza otra vez la lista oficial de IDs baneados, pero **no** bloquea: un ID puede banearse con el torneo en marcha y no se puede sacar de la lista de participantes. Si el formato o los campos extra cambiaron, también los actualiza en el torneo. Los tickets ya abiertos y los schedules ya creados **no** se tocan. Responde con un V2 verde `## Sheet Refreshed` (entradas y formato); si hay coincidencias, debajo va un V2 naranja de aviso que lista a los jugadores baneados. Audita (`Tournament sheet refreshed`, con el número de IDs baneados si hay).

## `/tournament delete`

| Campo | Tipo | Obligatorio |
|---|---|---|
| id | STRING (Autocomplete) | Sí |

Apaga automatización y **borra la config del torneo** más todo lo que el bot guardó de ese mundo: partidos, salas, schedules y asistencias. **No** borra canales Discord, la hoja de Google ni el bracket externo. La copia de la sheet en BD **pasa a histórico** (sigue saliendo en `/sheet find player` / `/sheet get`). Admin u Organiser. Audita.

La respuesta es un V2 rojo `## Tournament Removed`. Lleva lo borrado (**Cleared**: matches, rooms, schedules, attendance) y lo que se queda (**Left in place**) en una línea cada uno, y el footer `Removed by` con hora y la mención de `/sheet find player`.

## `/tournament info` / `/tournament list`

Info: un torneo completo. List: todos del servidor (efímero), con `N of 4 slots used`, una línea por torneo (formato y auto-room **On**/**Off**), el bracket en `-#` y el footer con la mención de `/tournament info`. No mutan. No auditan. Admin u Organiser.

El panel V2 de add / edit / info lleva:

- Título `##`: en `info` es el nombre con el bracket en `-#`; en `add` / `edit`, *Tournament Registered* / *Tournament Updated*.
- Una línea de identidad (formato, columnas extra, auto-room, API key).
- Si algo ya no existe, aviso con `alert`.
- El botón **Open sheet**.
- `### Roles`, `### Channels` (emparejados de dos en dos en la misma línea) y `### Ticket Categories`.

`edit` dice cuántos valores cambiaron y marca cada uno con *updated*. Omite categorías de tickets (y el canal Events Links) que no estén configuradas: no muestra *Not configured*. Footer en `info`: *Created by* con mención de quien registró el torneo.

## `/tournament report`

**Para qué:** Exportar el dossier del torneo. **Organiser**. Efímero. No muta. No audita.

| Campo | Tipo | Obligatorio |
|---|---|---|
| tournament | STRING (Autocomplete) | Sí |

Al ejecutarse, lee el bracket de Challonge **una vez** (con la key guardada del torneo) para que el avance sea el de ese momento. Si Challonge no responde, usa los partidos guardados en la última sincronización de salas y lo dice en el libro y en Discord. No escribe nada en el almacén.

**Respuesta (Components V2):** icono del servidor, nombre del torneo y la etapa en curso (la primera, en orden de bracket, con partidos sin terminar; *Bracket complete* si no queda ninguna). Bloque **Progress**: partidos completos / total y porcentaje, abiertos y pendientes. Bloque **Records**: asistencias, resultados y personas en el tablero. Bloque **To do**: cuántos pendientes hay, el desglose de los de prioridad alta y cuántos de menor prioridad quedan en el libro; si no hay ninguno, *Nothing to fix*. Luego el **File** `.xlsx` y el pie con quién lo pidió y de dónde salió el bracket.

El libro tiene siete hojas, en este orden. Los nombres de usuario, rol y canal van en texto plano, con el ID al lado. La API key no se escribe.

| Hoja | Qué lleva |
|---|---|
| Overview | Cifras clave (partidos completos, abiertos, resultados, asistencias con DW, pendientes con los de prioridad alta), avance por etapa (partidos, completos, abiertos, pendientes, barra y %, tickets, asistencias, resultados, fila total), las 5 personas con más trabajo y los schedules (total, completados, atrasados, próximos, próximos con juez y recorder, tiempo medio hasta el resultado). |
| To do | Pendientes, ordenados por prioridad y luego por orden de bracket. Cada fila: prioridad, comprobación, etapa, partido, ticket, comando con que se resuelve y detalle. Si no hay ninguno, lo dice. Ver la tabla de comprobaciones abajo. |
| Schedules | Todos los schedules, con o sin resultado, en orden de bracket. Estado (*Completed*, *Overdue*, *Upcoming*), hora programada, hora del resultado, minutos hasta el resultado, juez y recorder (*Open* si falta), quién confirmó *Present*, marcador, ticket y nota. |
| Attendance | Marcas activas, en orden de bracket. Etapa, partido, ticket, juez, recorder, si ocupó los dos puestos, marcador, juegos, ganador, `DW`, grabaciones, prueba del resultado si existe, si hay resultado declarado, quién marcó y cuándo. Las borradas no entran. |
| Work count | Una fila por persona. Rondas y juegos como juez, como recorder y en ambos puestos. Los `DW` entran en esa cubeta y además se listan aparte; esa columna no se suma a las rondas. No muestra oro. La tarifa del encabezado sale del formato guardado. |
| Results | Declaraciones de `/schedule results add`, en orden de bracket. Marcador, ganador, empate, decisión o default win (si la asistencia activa es `DW`), staff del schedule, quién declaró, cuándo, hora programada, minutos hasta el resultado, si hay asistencia, notas, nota del schedule, transcript, grabaciones y pruebas. |
| Configuration | Identidad, roles, canales, categorías, auto-room, alta del mundo y un snapshot: de dónde salió el bracket, partidos en el bracket, salas, schedules, resultados y asistencias. Lo que no está configurado sale como *Not configured*. |

**Comprobaciones de To do:**

| Prioridad | Comprobación | Se resuelve con |
|---|---|---|
| Alta | Partido completo en el bracket que tuvo ticket **y schedule** y no tiene asistencia activa. Los partidos cerrados sin ticket (forfeits automáticos) o sin schedule (descalificaciones subidas directo al bracket) no cuentan: sin schedule no hubo staff que marcar. | `/attendance mark` |
| Alta | Schedule cuya hora ya pasó y no tiene resultado declarado. | `/schedule results add` |
| Alta | Schedule en las próximas **24 horas** sin juez, sin recorder o sin ambos. | `/schedule update` |
| Media | Ticket abierto de un partido ya completo en el bracket. | `/ticket close` |
| Media | Resultado declarado sin asistencia activa. | `/attendance mark` |
| Baja | Asistencia activa sin grabaciones, salvo `DW`. | `/link add` |
| Baja | Partido abierto en el bracket sin ticket. | `/room create` |

## `/tournament salary`

**Para qué:** Exportar la hoja de salarios del torneo. **Organiser**. Efímero. No muta. No audita.

| Campo | Tipo | Obligatorio | Uso |
|---|---|---|---|
| tournament | STRING (Autocomplete) | Sí | Torneo a pagar |
| substitutes | INTEGER (0–5) | No | Filas de suplente en cada bloque de ganadores. Vacío = 0 |
| first · second · third | USER | No | Un miembro del equipo de cada puesto. El bot busca su equipo por Discord ID en la hoja del torneo y rellena sus jugadores |
| organizer_1 · organizer_2 | USER | No | Head Organizer y Organizer 2. Rellena nombre, MW ID y DC ID |
| helper_1 · helper_2 · helper_3 | USER | No | Helpers 1 a 3. Rellena nombre, MW ID y DC ID |

Un miembro que no está en ningún equipo registrado, o dos miembros del mismo equipo en dos puestos, responde *Unknown team* y no genera el libro. El nombre de un organizer o helper elegido es su username de Discord (como en Staff Works) y su MW ID sale de `/staff info` (vacío si no lo tiene).

Lee el bracket de Challonge **una vez** (link público, fecha de inicio y de fin). Si Challonge no responde, usa los partidos guardados en la última sincronización de salas, deja las fechas y el link en `—` y lo dice en el pie. No escribe nada en el almacén.

**Respuesta (Components V2):** icono del servidor, `# Salary sheet`, torneo · formato · tabla de pago. Una línea con partidos, partidos con staff y staff en la hoja; otra que recuerda que todo se paga por defecto salvo *Link Upload* en *No*, con cuántos default wins no se pagan; otra con los premios del tramo (o que Prizepool queda vacío por tener menos de 16 equipos); y la nota de que organizers, helpers, banner designer y los jugadores ganadores van vacíos. Luego el **File** `.xlsx` y el pie con quién lo pidió y de dónde salió el bracket.

El libro tiene tres hojas, en negro y dorado del servidor con el rojo como línea de acento:

| Hoja | Qué lleva |
|---|---|
| Salary | Título del torneo y el logo del servidor. **Tournament details**: nombre, formato, número de equipos (los registrados en la hoja, por fórmula sobre Teams), servidor, inicio, fin, link del bracket y tabla de pago. **Staff works**: una fila por persona con asistencia activa (Discord name y el Game ID de `/staff info`; vacío si no lo tiene). Juez, recorder y juez + recorder salen por fórmula de la hoja Matches; las tarifas son las del formato. Bonus a mano, total de oro, conversión (lista *Artcoin*, *Gold*, *VIP + AC*, *VIP + Gold*, *Other*) y salario final. Fila total. **Organizers** (2 filas, **26000** de oro por defecto), **Helpers** (3 filas, **10000** más **Bonus / Gift**) y **Banner Designer** (1 fila, quien hace los banners del torneo, **5000** más **Bonus / Gift**). Nombre, MW ID y DC ID salen de las opciones del comando; lo que no se elige queda vacío para llenar a mano, igual que remarks. El salario por defecto se puede cambiar. En organizers y helpers, si el nombre también está en Staff Works, **Staff Work (Gold)** trae su total de oro de staff y **Total Amount of Gold** lo suma (salario + bonus + staff); en Staff Works esa persona muestra *Paid in Org / Helper* en lugar del monto, para no pagarle dos veces. El banner designer va **aislado**: sin Staff Work, su total es salario + bonus, y si también fue staff cobra eso aparte en Staff Works. Luego van la conversión (misma lista) y el **Final Salary**, que solo aparece cuando la fila tiene nombre. **1st / 2nd / 3rd place**: filas de jugador según el formato (`4vs4` = 4) más `substitutes`. Con `first` / `second` / `third`, el título del bloque lleva el equipo y sus jugadores se rellenan en orden de slot (capitán primero): nombre en el juego, Game ID, Current Title (*Legend*, *Hero* o *None* según el texto de la hoja) y Discord ID; sin equipo, van vacías, con la lista *Legend*, *Hero*, *None* en Current Title. Bajo **Prizepool** van las columnas del premio de ese puesto (ver abajo), repetido en cada jugador. |
| Matches | Cada partido del bracket, de la primera llave a la última, en orden de bracket: fase, partido, marcador, juez, recorder, **Link Upload**, remarks, unidades pagadas (games en `4vs4`/`5vs5`, 1 por partido en el resto; `0` si el remark es *Default win*). |
| Teams | Todos los equipos de la copia almacenada de la hoja: nombre, jugadores, Game IDs y Discord IDs (uno por línea). |

**Staff y marcador.** El juez y el recorder salen solo de la **asistencia activa** (se paga por asistencia). Un partido sin asistencia queda sin staff; si tiene resultado declarado, su remark dice *No attendance mark*. El marcador sale de la asistencia, si no del resultado declarado, si no del bracket cuando el partido está completo.

**Link Upload.** Lista *Yes* / *No* (texto, para que funcione igual en Excel en cualquier idioma), solo en filas con recorder. Nace en *Yes* en todas: por defecto todo se paga. En *No* (el recorder no subió el video), la fila se pinta naranja y ese partido **no** se le cuenta al recorder. Al juez se le cuenta siempre. Si la misma persona fue juez y recorder (las fórmulas comparan las columnas Judge y Recorder de la fila), cobra la tarifa dual con *Yes* y la de juez con *No*.

**Default win.** Un partido `DW` **no se paga**: su fila lleva el remark *Default win* y vale `0` unidades, para el juez y para el recorder. Si se escribe *Default win* o *DW* a mano en el remark, la fila también pasa a `0`.

**Premios.** Salen del formato y del número de equipos registrados en la hoja (sin hoja guardada, los participantes de Challonge). Bajo **Prizepool** solo aparecen las columnas que el tramo usa: **Title**, **AC**, **HD**, **Premium (days)** e **Item / Ship**. Item / Ship sale vacío para llenarlo a mano y solo existe con **64+ equipos** en servidores de **más de 4000 miembros**. Con menos de 16 equipos no hay tramo: Prizepool es una sola columna vacía.

| Equipos | 1vs1 / 2vs2 | 3vs3 | 4vs4 / 5vs5 |
|---|---|---|---|
| 16–31 | 1) 1000 AC + 5000 HD · 2) 500 AC + 2500 HD · 3) 250 AC + 1000 HD | 1) Hero 1500 AC + 7500 HD · 2) 1000 AC + 5000 HD · 3) 500 AC + 2500 HD | 1) Legend 2000 AC + 10000 HD + 30d · 2) Hero 1500 AC + 7500 HD + 14d · 3) 1000 AC + 5000 HD + 7d |
| 32–63 | 1) Legend 1500 AC + 10000 HD + 30d · 2) Hero 1000 AC + 5000 HD + 14d · 3) 500 AC + 2500 HD + 7d | 1) Legend 2000 AC + 10000 HD + 30d · 2) Hero 1250 AC + 7500 HD + 14d · 3) 750 AC + 5000 HD + 7d | 1) Legend 2500 AC + 10000 HD + 30d · 2) Hero 1500 AC + 7500 HD + 14d · 3) 1000 AC + 5000 HD + 7d |
| 64+ | 1) Legend 2500 AC + 15000 HD + 30d · 2) Hero 1500 AC + 10000 HD + 14d · 3) 1000 AC + 5000 HD + 7d | 1) Legend 2500 AC + 15000 HD + 30d · 2) Hero 1500 AC + 10000 HD + 14d · 3) 1000 AC + 5000 HD + 7d | 1) Legend 3000 AC + 15000 HD + 30d · 2) Hero 2000 AC + 10000 HD + 14d · 3) 1000 AC + 5000 HD + 7d |

`Legend` es *Hero → Legend*. En servidores de más de 4000 miembros, 64+ equipos suma 1) Current Gacha-ship · 2) Current Gacha-item · 3) Current Event-Pass-item (columna Item / Ship). Cuando hay ship, el bloque del **1st place** lleva además **Owns Ship**, una lista *Yes* / *No* vacía para marcar si el jugador ya tiene esa nave.

**Valores guardados.** Cada fórmula se escribe con su resultado ya calculado: el libro se lee bien al abrirlo, también en la Vista protegida de Excel, que no recalcula ni deja usar las listas hasta **Habilitar edición**. Los números van sin separador de miles (`2500`).

**Salario final.** `Artcoin` = oro / 10 truncado (`AC`), `Gold` = oro (`HD`), `VIP + AC` = AC − 1600, `VIP + Gold` = oro − 16000 (`bp_vip`). Cada fila arranca en *Gold* si su total es menor a **1000** de oro (daría menos de 100 AC) y en *Artcoin* desde 1000; la org puede cambiarla en la lista. `Other` queda vacío.

## `/tournament role`

**Para qué:** Dar un rol Discord a jugadores de un torneo operable, por columna de **Discord ID**. **Organiser**. Lee la hoja **viva**. Audita si se asignó al menos un rol.

| Campo | Tipo | Obligatorio |
|---|---|---|
| tournament | STRING (Autocomplete) | Sí |
| role | ROLE | Sí |
| id_header | STRING (Autocomplete) | No |

`tournament` lista los torneos **de ese servidor**. `id_header` lista **solo** las columnas de Discord ID de ese formato: `1vs1` → 1 header, `2vs2` → 2, y así hasta `5vs5`. Los demás headers de la hoja no aparecen. El valor interno es el slot (capitán = 0). Los nombres salen de la fila 1 almacenada, o del contrato canónico (`Captain Discord ID`, `Player 2 Discord ID`, …).

Con `id_header`: asigna el rol a los jugadores de **esa** columna (Discord ID). Sin `id_header`: **todos** los jugadores de todas las columnas de Discord ID, pero **antes** un V2 de confirmación (qué rol, a quién, qué se omite). Es un aviso naranja con las columnas y los jugadores en una línea y dos viñetas (qué se omite, que no se puede deshacer). Los botones **Give to all players** (rojo) / **Cancel** solo los pulsa quien lanzó el comando, como dice el `-#` de encima. Sin confirmación no se asigna nada; cancelar deja *Role Assignment Cancelled* con `Cancelled by`.

El resultado es **un solo** V2: *Role Given to Players* con torneo y alcance en `-#` y todos los conteos en una línea (Given, Already had it, Not in server, Banned, Invalid ID, Failed). Debajo, solo los grupos con gente, cada uno con su conteo en el título: quienes recibieron el rol como menciones seguidas, y los problemas en viñetas con equipo e ID. Verde si todo salió, naranja si hubo saltos, rojo si no se dio a nadie. Footer `Given by` con hora.

Resuelve por Discord ID (snowflake). Omite y reporta: IDs inválidos o vacíos, no están en el servidor, ya tenían el rol, o están baneados (usuario o ID de juego oficial). En Discord **no** menciona la hoja.

## `/tournament validate`

**Para qué:** Comprobar que cada slot del formato está en el servidor y tiene el `verified_role` de `/settings`. **Organiser**. Lee la hoja **viva**. Si abre al menos un ticket, audita (**Tournaments**).

| Campo | Tipo | Obligatorio | Uso |
|---|---|---|---|
| tournament | STRING (Autocomplete) | Sí | Torneo de ese servidor |
| category | CHANNEL (categoría) | Sí | Donde se crean los tickets |
| transcript_channel | CHANNEL | Sí | Destino del transcript de esos tickets |
| secondary_category | CHANNEL (categoría) | No | Desborde cuando la primera llega a **50** canales |

Cada slot del formato (`1vs1`…`5vs5`) queda en uno de tres resultados:

| Resultado | Cuándo |
|---|---|
| verified | En el servidor y con el rol |
| missing_role | En el servidor, sin el rol |
| not_in_server | No está, el ID no es un snowflake, o la celda de Discord está vacía. Un hueco del formato cuenta como fallo |

El equipo pasa solo si **todos** sus slots están `verified`. Esos equipos no reciben canal.

Si no pasa, se abre un canal de texto en `category` (o en `secondary_category` si la primera está llena, **50** canales). `@everyone` no lo ve. Lo ven el admin y el helper **de ese torneo**, más un miembro del roster: el capitán si está en el servidor; si no está o Discord no lo dejó entrar, el siguiente slot, en orden, hasta que uno quede dentro. Si nadie del equipo está en el servidor, no se crea canal y el equipo sale en la lista **No one to add** de la respuesta.

Al crear el canal se publica un Components V2 y, después, un mensaje de texto:

1. Título: `Group Validation Ticket` y, debajo, `Captain · @usuario` con **ping** a quien quedó en el canal (`Team contact` si no es el capitán). Es la única mención del V2 que notifica
2. Separador
3. Reglas: todos los registrados deben estar verificados. Menciona el `verified_role` de `/settings` y, al cerrar, el `admin_role` del torneo (sin ping)
4. Separador
5. Subtítulo **Issues**: una línea por slot con problema, `- @usuario **tag** -` y el mismo rótulo que Verification en `/team info` (`Not verified` o `Not in server`, con el emoji de error). Sin ID válido no hay mención: va el tag o el nombre del slot
6. Mensaje de texto que menciona a quien quedó en el canal: *Please read this and take care of solving it as soon as possible.*

El topic del canal queda `Group validation | Tournament ID: <id de Challonge> | Transcript: <id del canal>`. Ese canal es el de `transcript_channel` de este comando, no el transcript de las salas. Este comando no genera el HTML. `/ticket close` dentro de ese canal avisa en efímero que se borra en **5** segundos, envía el transcript al canal anotado y borra el canal. `reopen` y `delete` no lo archivan. La respuesta de `validate` se publica en el canal donde se usó:

- Un V2 con el título según el resultado, y el torneo con el `verified_role` en una línea.
- **Checked**, **Verified**, **Tickets** y **No one to add** en una línea.
- Las categorías y el canal de transcripts en otra, y una frase corta.
- Debajo, solo las secciones con contenido (*Opened*, *No One to Add*, *Category Full*, *Could Not Continue*, *Channel Not Created*). Cada una lleva el conteo en el título y los canales o equipos seguidos.
- Naranja si quedan huecos.
- Footer `Requested by` con hora.
