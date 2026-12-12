# Enterado (demo)

MVP de una app de comunicación institucional: avisos con prioridad, agenda de los próximos días, comunicación por grupo, confirmación de lectura y pagos con recibo. Pensada para colegios, pero sirve para cualquier organización que hoy avisa por WhatsApp.

Todo es de prueba: los datos son inventados y lo que se hace queda guardado solo en el navegador (localStorage). No hay servidor ni base de datos.

## Perfiles de prueba

| Perfil | Usuario | Qué puede hacer |
|---|---|---|
| Docente de aula | Laura Méndez, 3° A | Inicio en Mi aula: qué falta leer o responder en sus avisos; publica solo en su grupo, ve quién leyó y confirmó, recuerda a los que faltan; bandeja con consultas y mensajes a una familia |
| Dirección | Andrés Rivas | Comunica a todo el colegio, a un nivel o a un grupo; seguimiento de lectura por grupo y participación en eventos; bandeja con consultas |
| Administración | Carla Suárez | Cuotas del mes, registra pagos, emite recibos, recuerda vencimientos; bandeja con consultas sobre pagos |
| Familia | Familia Pereira (Sofía en 3° A, Tomás en Sala 5) | Agenda, avisos del aula de cada hijo, bandeja en una sola lista (lo urgente fijado arriba, después lo último) donde se responde desde la misma fila; las consultas se ven como un ida y vuelta formal y quedan abiertas hasta que alguien del equipo las marca resueltas; al quedar al día suma una racha de días; legajo con recibos |

En lugar de un ranking hay dos cosas:

1. **Bandeja y seguimiento de lectura**: la familia tiene todo en una sola lista, lo último arriba, y cada ficha dice en qué quedó (por confirmar, respondida, esperando respuesta, resuelto); el colegio ve el % de lectura y de confirmación por aviso y por grupo, con un botón para recordar a los que faltan.
2. **Participación en eventos**: confirmaciones de asistencia y autorizaciones por evento y por grupo.

Además, todo llega a la misma Bandeja:

- **Consultas**: mientras están abiertas, cualquiera de los dos lados puede seguir escribiendo en la misma (la familia suma lo que le faltó); solo el equipo las marca resueltas. Se puede adjuntar una imagen o un PDF.
- **Tareas**: alguien del equipo asigna algo concreto a familias (de un grupo, todas o algunas) o a otra persona del equipo. Llega con un botón Hecho; quien la asignó ve quién falta y puede recordar. Se pueden atar a un aviso.
- **Adjuntos en avisos**: hasta 3 por aviso, imagen, PDF o link. Las imágenes se ven dentro del aviso.
- **Documentos**: la familia pide una constancia desde su Legajo; Administración la manda en PDF con un toque y queda guardada en el Legajo de la familia.
- **Retiros**: la familia avisa quién retira a su hijo, qué día y a qué hora; le llega a la docente del grupo y a Dirección, que lo marcan visto.

Cada perfil arranca con una inducción corta donde se prueba una acción real (autorizar, recordar, registrar un pago). Con "Ya tengo cuenta" se entra directo.

## Cómo correrlo

Es un sitio estático, sin build. Servilo con cualquier servidor estático, por ejemplo:

```
npx serve .
```

En Vercel se publica tal cual (sin comando de build, carpeta raíz).
