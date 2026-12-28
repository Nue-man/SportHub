import { Reflector } from '@nestjs/core';
import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { HealthController } from '../src/health.controller';
import { RolesGuard } from '../src/auth/roles.guard';
import { AppRole, ROLES_KEY } from '../src/auth/roles';

function mockContext(roles: string[], required: AppRole[]): ExecutionContext {
  return {
    getHandler: () => ({}),
    getClass: () => ({}),
    switchToHttp: () => ({
      getRequest: () => ({ user: { sub: 'u-1', roles } }),
    }),
  } as unknown as ExecutionContext;
}

describe('notification-service starter tests', () => {
  it('returns ok status from /health', () => {
    const controller = new HealthController();
    const res = controller.health();
    expect(res.status).toBe('ok');
    expect(res.service).toBe('notification-service');
  });

  it('allows access when user has required role', () => {
    const reflector = new Reflector();
    jest.spyOn(reflector, 'getAllAndOverride').mockImplementation((key) =>
      key === ROLES_KEY ? [AppRole.ADMIN] : false,
    );
    const guard = new RolesGuard(reflector);
    expect(guard.canActivate(mockContext([AppRole.ADMIN], [AppRole.ADMIN]))).toBe(true);
  });

  it('rejects access when user lacks required role (defense in depth)', () => {
    const reflector = new Reflector();
    jest.spyOn(reflector, 'getAllAndOverride').mockImplementation((key) =>
      key === ROLES_KEY ? [AppRole.INTERNAL_SERVICE] : false,
    );
    const guard = new RolesGuard(reflector);
    expect(() =>
      guard.canActivate(mockContext([AppRole.MEMBER], [AppRole.INTERNAL_SERVICE])),
    ).toThrow(ForbiddenException);
  });
});
