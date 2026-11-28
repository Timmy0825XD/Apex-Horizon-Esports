# Schedules: tiempo, staff y confirmación

Un partido tiene **como máximo un schedule activo**. Se crea **dentro del ticket**. La hora es UTC y debe quedar **al menos 10 minutos en el futuro**.

Sin `schedules_channel` de `/settings` no hay `/schedule create`.

## Cupo por minuto y choques de staff

Solo cuentan los schedules **vivos**: sin `/schedule results add` y con el ticket abierto. Se cuentan en todo el servidor, sumando torneos.

- **Cupo:** como máximo **4** schedules vivos en el mismo minuto UTC (cuatro a las 21:00 llenan las 21:00; las 21:15 tienen su propio cupo). `/schedule create` y el cambio de hora de `/schedule update` se rechazan con *Time slot full* si ese minuto ya tiene 4.
- **Staff:** un juez o grabador no puede tener puesto en dos schedules vivos que empiecen a **menos de 30 minutos** entre sí (30 minutos justos sí se permiten). La misma persona puede ser juez y grabador del mismo schedule. Se rechaza con *Staff already booked*, sin excepciones de rol, en las tres vías: botón **Assign**, `judge` / `recorder` de `/schedule create` y de `/schedule update`. El mensaje enlaza el ticket y la hora del partido con el que choca.
- **Cambio de hora:** si al mover un schedule su juez o grabador queda a menos de 30 minutos de otro partido suyo, el cambio se guarda y esa persona **sale del puesto** (pierde el ticket y su confirmación). El ticket publica que fue retirado por el choque y la respuesta efímera de quien actualizó añade un bloque **Find a replacement** con los nombres. La auditoría de la actualización lo lista como *Removed for clash*.
- Los rechazos no se auditan: no hubo mutación.

Las respuestas del comando son **Components V2**, publicadas en el canal. `/schedule update` es la excepción: el aviso de que se actualizó y los errores de ese subcomando son **efímeros**. El aviso de asignar, el de renuncia o reemplazo y la confirmación de asistencia también son V2 (de una línea). El post del schedule (ticket y canal de schedules), la declaración de results y **New Schedule** también son V2; los pings van en un Text Display encima de la tarjeta, que sí notifica. Molde, colores y qué notifica: [../commands/schedule.md](../commands/schedule.md).

| Acción | Rol |
|---|---|
| Crear, actualizar, borrar | Admin o helper **de ese torneo** |
| Ver (`show`), listar sin asignar | **Staff** del servidor |
| Refresh (botones de reclamar) | **Judge** o **Recorder** del servidor |
| Declarar o borrar results | **Judge** del servidor |
| Resign | Solo el asignado, en el ticket |

El capitán no ejecuta ningún subcomando.

## Ver

`/schedule show` lista o abre la ficha de cualquier schedule cuyo torneo **sigue registrado**. No hay un estado “inactivo” aparte: si el torneo se borró, el schedule no se muestra. El estado del schedule no lo oculta.

- **Pending**: la hora es futura y no hay declaración.
- **Completed**: existe `/schedule results add`.
- **Result pending**: la hora ya pasó y no hay declaración.

`filter` puede ser todos, solo pendientes, pasados (completados y resultado atrasado) o solo resultado atrasado. `tour` y `user` (juez o recorder) se combinan con ese filtro. `match` abre una sola ficha. La respuesta es Components V2 en el canal, 5 por página. No audita.

## Sin asignar

`/schedule unassigned` lista los schedules cuyo torneo sigue registrado, no tienen resultado, el ticket sigue abierto, y les falta juez, recorder o ambos. Un resultado o un ticket cerrado los deja fuera. No audita. Components V2, 5 por página, sin ping. Cada fila muestra enfrentamiento, hora, estado, torneo, canal y las dos líneas de staff; el puesto vacío dice *Open*. `filter` elige cualquier hueco, ambos vacíos, solo sin juez o solo sin recorder. Con cualquier hueco, agrupa ambos vacíos, solo juez y solo recorder, y dentro de cada grupo ordena por hora.

## Al crear

- Orden visible en Discord:
  1. El ticket muestra "pensando…" (público).
  2. El canal de thumbnails recibe la imagen.
  3. Si vienen juez o recorder, reciben acceso al ticket (no se ve en el chat).
  4. El ticket recibe el post del schedule (V2), ya con el staff, y hace ping **solo** a los dos capitanes.
  5. El ticket publica el aviso de asignación: uno por puesto si son dos personas, uno solo si la misma persona toma ambos.
  6. El canal de schedules recibe el post con los botones Assign. Menciona a los capitanes sin ping.
  7. El ticket se marca con `🔴`.
  8. Se crea el evento del servidor, ya con portada.
  9. El staff chat recibe **New Schedule** y el canal de logs, la auditoría.
  10. "pensando…" pasa a **Schedule created**. Sale solo cuando todo lo anterior terminó.
- Bloquean: thumbnail, acceso del staff al ticket, post del ticket y post del canal de schedules. Si uno falla o tarda demasiado, se deshace todo lo publicado (acceso, mensajes, schedule) y el comando responde con el error. Si un paso que agotó su tiempo termina después, el bot también lo deshace.
- No bloquean: aviso de asignación, `🔴`, evento, **New Schedule** y auditoría. El schedule queda creado y quien lo creó recibe un solo efímero, **Finish manually**, con lo que falló (por ejemplo, añadir el `🔴` a mano).
- `judge` y `recorder` solo se asignan si ese usuario tiene el rol de juez o de grabador. Si no lo tiene, no se crea ni se actualiza el schedule.
- `notify` es opcional. En `false` no se publica **New Schedule** en el staff chat. Omitido o `true` lo publica cuando queda al menos un puesto libre.
- Se crea un evento externo del servidor: nombre `lado vs lado`, portada del thumbnail, inicio a la hora UTC y fin 30 minutos después, ubicación el nombre del servidor, y la descripción con torneo, grupo, ronda, hora local, canal, capitanes y staff. Si ese evento ya está terminado o cancelado, el bot no lo edita. Si la hora del schedule pasa a ser futura, crea uno nuevo y guarda ese id. Si la hora ya pasó, deja el evento terminado y no lo registra como error.- El canal del partido lleva prefijo `🔴` mientras el schedule vive.
- Miniatura en el canal de thumbnails de `/settings`, con el fondo que le toca en la rotación.

## Fondos de thumbnail

Los archivos viven en `assets/backgrounds/`, numerados `1.png` … `10.png`. No existe `0.png`. Cada schedule nuevo del servidor toma el siguiente número. Después de `10` vuelve a `1`. Dos schedules seguidos no comparten fondo; a partir del undécimo el ciclo se repite.

El bot compone sobre ese fondo una tarjeta 16:9 (1280×720, JPEG) de estilo esports minimalista con la identidad negra, dorada y roja de Apex Horizon. El fondo se oscurece con un velo y una viñeta, y una banda más oscura va detrás de los equipos. El único marco son cuatro esquinas tipo HUD: una escuadra dorada biselada, tres franjas diagonales rojas por dentro y marcas punteadas a lo largo de cada brazo. De arriba abajo: icono del servidor donde se ejecuta (si tiene) con aro dorado, nombre del torneo, una raya roja, etapa en dorado, `team_1 VS team_2` (el `VS` en rojo, sin adornos), fecha y hora UTC (`SAT 14 NOV 2026 | 19:30 UTC`, la hora en dorado) y el nombre del servidor. Cada parte tiene su fuente, todas OFL y guardadas en `assets/fonts/`: **Chakra Petch Bold** para el torneo, **Saira Condensed ExtraBold** para los equipos, **Audiowide** para el `VS`, y **Rajdhani** SemiBold/Bold para etapa, fecha, hora y servidor. Los textos se normalizan en mayúsculas y se miden con la fuente real. Un nombre de equipo largo primero reduce la fuente, luego se parte en dos líneas equilibradas y, si aún no cabe, termina en elipsis; el resto de textos reduce la fuente y luego usa elipsis. Ningún texto puede salir del lienzo ni invadir el `VS`. `npm run thumbnail:preview` genera la misma imagen con datos de ejemplo, sin crear un schedule.

Etapa impresa: con grupo, `GROUP A · ROUND n`; ronda negativa, `LOSERS ROUND n`; la última ronda del cuadro de ganadores es `FINAL` (`GRAND FINAL` si hay cuadro de perdedores); la anterior a la final en eliminación simple es `SEMIFINAL`; el partido cuyos dos lados llegan como perdedores de otro partido es `3RD PLACE`. El resto: `ROUND n`. El indicador de 3er puesto lo trae Challonge (`player1_is_prereq_match_loser` y `player2_is_prereq_match_loser`) y se guarda en el partido al sincronizar el bracket.

El schedule guarda su número. `regenerate_image` reconstruye la tarjeta con **ese** fondo y los datos actuales, la aplica a los posts del schedule, al mensaje del canal de thumbnails y a la portada del evento. No consume el siguiente número. Cambiar la fecha u hora también reconstruye la imagen automáticamente.

## Al actualizar

La respuesta de `/schedule update` (éxito y error) es efímera. Cualquier `/schedule update` vuelve a publicar el mensaje del ticket. El texto menciona a los capitanes y, si el juez o el grabador están asignados, también a ellos. Esas menciones hacen ping. El post del canal de schedules enseña el mismo texto y no vuelve a notificar.

## Al actualizar fecha/hora

Basta un trozo (`hour`, `minute`, `day`, `month` o `year`). El resto se conserva de la hora ya guardada. La fecha resultante, en el momento del comando, no puede estar en el pasado ni a menos de 10 minutos. Si la hora cambia, se **reinicia** el flujo de recordatorio y urgencia (se borran mensajes viejos de T-10 / T-0).

## Botones

Los botones verdes **Assign** viven solo en el post del canal de schedules. El ticket no los lleva. Al crear, el staff chat recibe **New Schedule** solo por los puestos que quedaron libres: si ya hay juez, menciona solo grabador, y al revés. Si ambos vienen asignados, no se envía. `notify=false` en `/schedule create` tampoco lo envía; si el campo se omite o es `true`, el aviso sale igual que antes. Quien tiene el rol pulsa, el bot guarda el puesto, abre el ticket, repinta los posts, escribe en el ticket, en un V2 verde de una línea, que quedó asignado y cierra con el emoji de arrive. En privado, quien pulsa recibe un V2 verde **Seat claimed** con el partido y el botón **Open ticket**; si no puede tomarlo (puesto tomado, botones cerrados, choque de horario, sin rol), un V2 naranja que lo explica. La renuncia usa el mismo texto y cierra con el emoji de resign. Ese mismo aviso sale siempre que un juez o recorder se vincula o se suelta: al preasignarlo en `/schedule create`, al asignarlo, reemplazarlo o quitarlo en `/schedule update`, al pulsarlo, al hacer `/schedule resign` y cuando el worker lo saca a las T-0. Le responde en privado. El mismo botón se apaga. Si dos personas pulsan a la vez, el puesto es del primero que el almacén registra; el otro recibe *Seat taken* y no gana acceso al ticket. Si el bot no logra abrirle el ticket, el puesto se libera y se le avisa en privado. Siguen activos **10 minutos** tras crear, tras `/schedule refresh`, o tras el post urgente. Después se bloquean. Un puesto lleno sigue apagado aunque se refresque.

**Anti-autoclick.** Cada vez que se abre la ventana (crear, `/schedule refresh`, post urgente), los Assign salen **desactivados**. Se encienden solos tras un tiempo al azar de **2 a 3 segundos** (`claimsUnlockAt`), que no se muestra, para que un script no pueda calcular el momento exacto. El bot cuenta el desbloqueo desde que la edición que enciende el botón queda publicada. Todos los tiempos se miden con la hora de Discord (el ID de la interacción), no con la hora en que el bot recibe el clic. Dos clics se bloquean:

- **Adelantado:** pulsar por la API mientras el botón sigue desactivado (solo posible con un cliente modificado o un script). Responde *Not open yet* y audita **Early claim blocked** con cuántos ms se adelantó.
- **Demasiado rápido:** pulsar en menos de **700 ms** desde que el botón se encendió, más rápido de lo que reacciona una persona. Responde *Too fast* y audita **Fast claim blocked** con el tiempo de reacción.

En los dos casos no recibe el puesto y queda **bloqueado de ese schedule 5 minutos** (`claimBlocks`, los dos puestos). Mientras dure, cualquier Assign de ese partido le responde *Claim blocked* con la hora en que se libera, sin nuevo log. El bloqueo no afecta a otros schedules ni a otras personas, y `/schedule refresh` no lo quita. El log **Seat claimed** incluye el tiempo de reacción del clic aceptado. Tras un reinicio, el bot retoma los desbloqueos pendientes y arma las ventanas abiertas que no tenían hora de desbloqueo.

Si el schedule ya tiene `/schedule results add`, o el ticket del partido está cerrado, el partido concluyó: nadie toma juez ni recorder. El botón responde que el partido concluyó y el post queda con los Assign apagados. `/schedule update` no asigna esos puestos; quitarlos, cambiar la hora, la nota o regenerar la imagen sigue permitido. `/schedule refresh` no vuelve a abrir la ventana. Su lista solo ofrece schedules con hora UTC todavía futura, sin resultado y con el ticket abierto; si la hora ya pasó, el comando no abre los puestos. El worker no reactiva los botones ni publica el reemplazo urgente. Al declarar o borrar el resultado, y al cerrar o reabrir el ticket, el post se vuelve a pintar: apagado mientras siga concluido, o según la ventana de 10 minutos si el ticket está abierto y no hay resultado.

El recordatorio T-10 va en el ticket como Components V2: las menciones de capitanes y staff van fuera de la tarjeta (hacen ping); la tarjeta dorada lleva torneo y fase, **Match starts** con hora relativa, el enfrentamiento con la hora UTC y local, la indicación de leer las reglas del canal del torneo y el bloque **Staff check** (cada puesto con *waiting* o *confirmed*). No repite el embed ni la miniatura. Cada puesto ocupado tiene un botón **Present** (azul) que pasa a **Confirmed** (verde, apagado); al pulsarlo se repinta el Staff check. Solo el asignado puede pulsarlo, y solo antes de la hora. El ticket anuncia la confirmación con un V2 verde de una línea. Un recordatorio publicado antes del rediseño (embed) solo cambia sus botones.

Dos minutos antes, si falta un puesto o alguien asignado no confirmó, el canal de schedules recibe un **mensaje rojo nuevo** en Components V2 que menciona solo ese rol (fuera de la tarjeta) y reactiva los botones 10 minutos en ese mensaje y en el post original. La tarjeta **Urgent Staff Replacement** lleva el partido, cuándo empieza, el ticket, el bloque **Missing** (quién *did not confirm*, puesto *Open* o *confirmed*) y los Assign dentro. Si ambos confirmaron, no hay urgencia. A las T-0, quien estaba asignado y no confirmó queda como renuncia, pierde el ticket y el ticket lo dice. Quien toma un puesto con **Assign** después de que salió el recordatorio T-10 queda **confirmado** al tomarlo: el Staff check de ese recordatorio no tiene su botón **Present**, y tomar el puesto tan cerca de la hora ya es la confirmación. Si ya hay resultado o el ticket está cerrado, ni T-2 ni T-0 abren puestos ni publican esa urgencia.

## Salidas y borrado

- `/schedule resign` es la salida voluntaria (Judge, Recorder o ambos). El partido puede volver a `/schedule unassigned`.
- `/schedule delete` (con confirmación) borra los posts del schedule, recordatorios, urgencias y quita el `🔴`. También quita su resultado (`/schedule results add`) y la asistencia activa del partido (soft-delete, avisos del ticket y del canal de asistencia). No se recupera y no deshace `/bracket upload`.

## Results (declaración pública, no bracket)

`/schedule results add` lo ejecuta quien tiene el rol **judge**. Exige: schedule existente, hora ya pasada, un solo resultado por schedule. Si dos jueces lo declaran a la vez, gana el primero que se guarda; al otro se le borran sus posts y recibe *Result already posted*. El único empate permitido es **0 - 0**. Las imágenes son opcionales. Publica una tarjeta V2 verde en el ticket y en el canal de resultados, con el marcador, las pruebas en galería y los botones de grabación. La línea de arriba del ticket dice **Match Complete!**, menciona a los capitanes y les hace ping. Los botones **Recording N** los llenan `/attendance mark` y `/link add` con `attachResultsLinks`. `/link delete` y `/attendance delete` lo vacían. No lleva botón de Transcript: cuando `/bracket upload` lo publica y llama `attachResultsTranscript`, el título `lado vs lado` pasa a ser un enlace al mensaje del transcript. El capitán no interviene.

`/schedule results delete` también lo ejecuta el rol **judge**. Quita la declaración del ticket y del canal de resultados; **no** borra el schedule. **No** deshace `/bracket upload`.

## Relacionado

- Ciclo: [../product/match-lifecycle.md](../product/match-lifecycle.md)
- Worker T-10/T-0: [../platform/workers.md](../platform/workers.md)
- Asistencia: [attendance-payroll.md](attendance-payroll.md)
- Comandos: [../commands/schedule.md](../commands/schedule.md)
