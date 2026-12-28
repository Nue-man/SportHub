import 'reflect-metadata';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
  );
  app.enableShutdownHooks();

  const config = new DocumentBuilder()
    .setTitle('SportHub C6 — Report Management')
    .setDescription('ADMIN-only reporting component aggregating C1–C4 read APIs into cached snapshots and exporting filtered PDF and Excel (.xlsx) reports.')
    .setVersion('1.0.0')
    .addBearerAuth()
    .build();
  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('docs', app, document, { jsonDocumentUrl: 'openapi.json' });

  const port = Number(process.env.PORT ?? 3006);
  await app.listen(port, '0.0.0.0');
  console.log(`report-service listening on port ${port}`);
}

bootstrap();
