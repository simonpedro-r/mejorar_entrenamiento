# Mis entrenamientos de rugby

Aplicación web personal para registrar entrenamientos de rugby, seguir una meta semanal y ver cómo cambia la carga de una semana a otra.

**[Abrir la app](https://simonpedro-r.github.io/mejorar_entrenamiento/)**

No hay que instalar nada ni crear una cuenta.

## Usarla sin conexión

También puedes tenerla en tu computadora. Esa copia guarda sus datos aparte de los de la versión en línea.

1. Descarga el proyecto con **Code > Download ZIP** y descomprímelo, o clónalo:

   ```
   git clone https://github.com/simonpedro-r/mejorar_entrenamiento.git
   ```

2. Abre `index.html` con doble clic. Los tres archivos deben estar en la misma carpeta.

## Cómo se usa

| Quiero... | Cómo |
| --- | --- |
| Registrar un entrenamiento | Completa fecha, tipo, duración y esfuerzo (de 1 a 10), agrega notas si quieres y pulsa **Guardar**. |
| Fijar mi meta | Cambia **Meta semanal**, de 1 a 14 sesiones. La pelota avanza hacia el try con cada sesión de la semana. |
| Ver mi progreso | Revisa el gráfico de las últimas 8 semanas por carga, minutos o sesiones. También puedes verlo como tabla. |
| Revisar lo que hice | Mira el **Historial** y fíltralo por tipo de entrenamiento. |
| Corregir o borrar | Pulsa **Editar** o **Eliminar** en el historial. Eliminar no se puede deshacer. |

Las semanas van de lunes a domingo.

## Qué es la carga

Carga = minutos × esfuerzo. Por ejemplo, 90 minutos con esfuerzo 6 son 540.

Sirve para comparar semanas: un salto brusco de una a otra es señal para bajar el ritmo. Es una referencia, no reemplaza el consejo de tu entrenador o de un profesional de la salud.

## Dónde se guardan los datos

Solo en el navegador donde abres la app (`localStorage`). No se envían a ningún servidor ni se sincronizan entre dispositivos, y se pierden si borras los datos del navegador.

Usa **Descargar copia** de vez en cuando para guardar un respaldo `.json`. Con **Restaurar copia** lo recuperas; esto reemplaza los entrenamientos y la meta que haya en ese momento.

## Personalizarla

Los tipos de entrenamiento están en la lista `TYPES`, al inicio de `app.js`. Si quitas o renombras uno que ya usaste, los registros anteriores conservan el nombre viejo y las copias que lo incluyan no se podrán restaurar.

## Tecnología

HTML, CSS y JavaScript, sin dependencias ni pasos de compilación. Se adapta al modo claro u oscuro del sistema.

- `index.html`: estructura de la página
- `styles.css`: diseño
- `app.js`: datos, gráfico e historial
