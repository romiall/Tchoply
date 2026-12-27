import { Global, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AdminController } from './admin.controller';
import { AuthController } from './auth.controller';
import { AuthGuard } from './auth.guard';
import { AuthService } from './auth.service';
import { LoginRateLimiterService } from './login-rate-limiter.service';
import { PasswordService } from './password.service';
import { PermissionGuard } from './permission.guard';
import { SessionService } from './session.service';

@Global()
@Module({
  controllers: [AuthController, AdminController],
  providers: [
    PasswordService,
    LoginRateLimiterService,
    SessionService,
    AuthService,
    {
      provide: APP_GUARD,
      useClass: AuthGuard
    },
    {
      provide: APP_GUARD,
      useClass: PermissionGuard
    }
  ],
  exports: [PasswordService, SessionService, AuthService]
})
export class AuthModule {}
