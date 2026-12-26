import { Global, Module } from '@nestjs/common';
import { ApiConfig, parseApiConfig } from '@tchoply/config';

export const API_CONFIG_TOKEN = Symbol('API_CONFIG_TOKEN');

@Global()
@Module({
  providers: [
    {
      provide: API_CONFIG_TOKEN,
      useFactory: (): ApiConfig => parseApiConfig(process.env)
    }
  ],
  exports: [API_CONFIG_TOKEN]
})
export class AppConfigModule {}
