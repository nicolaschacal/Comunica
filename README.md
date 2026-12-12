# Enterado (demo)

MVP de una app de comunicación institucional: avisos con prioridad, agenda de los próximos días, comunicación por grupo, confirmación de lectura y pagos con recibo. Pensada para colegios, pero sirve para cualquier organización que hoy avisa por WhatsApp.

Todo es de prueba: los datos son inventados y lo que se hace queda guardado solo en el navegador (localStorage). No hay servidor ni base de datos.

## Perfiles de prueba

| Perfil | Usuario | Qué puede hacer |
|---|---|---|
| Docente de aula | Laura Méndez, 3° A | Publica solo en su grupo, ve quién leyó y confirmó, recuerda a los que faltan; bandeja con consultas y mensajes a una familia |
| Dirección | Andrés Rivas | Comunica a todo el colegio, a un nivel o a un grupo; seguimiento de lectura por grupo y participación en eventos; bandeja con consultas |
| Administración | Carla Suárez | Cuotas del mes, registra pagos, emite recibos, recuerda vencimientos; bandeja con consultas sobre pagos |
| Familia | Familia Pereira (Sofía en 3° A, Tomás en Sala 5) | Agenda, avisos del aula de cada hijo, bandeja en una sola lista (lo último arriba) con avisos, eventos por confirmar o autorizar y consultas, cada uno con su estado, legajo con recibos |

En lugar de un ranking hay dos cosas:

1. **Bandeja y seguimiento de lectura**: la familia tiene todo en una sola lista, lo último arriba, y cada ficha dice en qué quedó (por confirmar, respondida, esperando respuesta, resuelto); el colegio ve el % de lectura y de confirmación por aviso y por grupo, con un botón para recordar a los que faltan.
2. **Participación en eventos**: confirmaciones de asistencia y autorizaciones por evento y por grupo.

## Cómo correrlo

Es un sitio estático, sin build. Servilo con cualquier servidor estático, por ejemplo:

```
npx serve .
```

En Vercel se publica tal cual (sin comando de build, carpeta raíz).
