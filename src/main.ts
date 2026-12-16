
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { ValidationPipe } from '@nestjs/common';
import { HttpExceptionFilter } from './common/http-exception.filter';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  // Prefijo global
  app.setGlobalPrefix('api');

  // Validaciones globales
  app.useGlobalPipes(
    new ValidationPipe({
      transform: true,
      whitelist: true,
      forbidNonWhitelisted: true,
    }),
  );

  // Filtro global de errores
  app.useGlobalFilters(new HttpExceptionFilter());

  // Configuración CORS
  app.enableCors({
    origin: (origin, callback) => {
      // Permitir peticiones sin origen
      if (!origin) {
        return callback(null, true);
      }

      const isAllowed =
        origin.startsWith('http://localhost') ||
        /\.vercel\.app$/.test(origin);

      if (isAllowed) {
        callback(null, true);
      } else {
        callback(new Error('Bloqueado por políticas de CORS'));
      }
    },
    methods: 'GET,HEAD,PUT,PATCH,POST,DELETE,OPTIONS',
    credentials: true,
  });

  // Puerto de Render o local
  await app.listen(process.env.PORT || 3000);
}

bootstrap();
