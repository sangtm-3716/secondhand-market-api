import {
  ClassSerializerInterceptor,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  UseInterceptors,
} from '@nestjs/common';
import { ApiBearerAuth, ApiResponse, ApiTags } from '@nestjs/swagger';
import { UserRole } from '../../common/enums/user-role.enum';
import { TransformInterceptor } from '../../common/transform.interceptor';
import { Roles } from '../auth/decorators/roles.decorator';
import { AdminService } from './admin.service';

@ApiTags('admin')
@ApiBearerAuth()
@ApiResponse({ status: 401, description: 'MISSING_TOKEN or INVALID_TOKEN' })
@ApiResponse({ status: 403, description: 'FORBIDDEN_ROLE: admin only' })
@Roles(UserRole.Admin)
@UseInterceptors(TransformInterceptor, ClassSerializerInterceptor)
@Controller({ version: '1', path: 'admin' })
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  @Get('posts/:id')
  @ApiResponse({
    status: 200,
    description: 'Post detail, including soft-deleted posts (deletedAt set)',
  })
  @ApiResponse({
    status: 400,
    description: 'Validation failed (uuid is expected)',
  })
  @ApiResponse({ status: 404, description: 'POST_NOT_FOUND' })
  findPost(@Param('id', ParseUUIDPipe) id: string) {
    return this.adminService.findPost(id);
  }

  @Delete('posts/:id')
  @ApiResponse({ status: 200, description: 'Post soft-deleted' })
  @ApiResponse({
    status: 400,
    description: 'Validation failed (uuid is expected)',
  })
  @ApiResponse({ status: 404, description: 'POST_NOT_FOUND' })
  removePost(@Param('id', ParseUUIDPipe) id: string) {
    return this.adminService.removePost(id);
  }

  @Patch('users/:id/lock')
  @ApiResponse({
    status: 200,
    description: 'User locked, without passwordHash',
  })
  @ApiResponse({
    status: 400,
    description: 'Validation failed (uuid is expected)',
  })
  @ApiResponse({ status: 404, description: 'USER_NOT_FOUND' })
  lockUser(@Param('id', ParseUUIDPipe) id: string) {
    return this.adminService.lockUser(id);
  }
}
