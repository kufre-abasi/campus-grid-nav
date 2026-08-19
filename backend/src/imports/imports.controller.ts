import {
  BadRequestException,
  Controller,
  Get,
  Param,
  Post,
  Query,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { ImportKind, OrgRole } from '@prisma/client';
import { ImportsService } from './imports.service';
import { buildTemplate } from './parser';
import { OrgGuard } from '../common/org.guard';
import { RequireOrgRole } from '../common/org-role.decorator';
import { AuthUser, CurrentOrgId, CurrentUser } from '../common/current-user.decorator';

const MAX_SIZE = 10 * 1024 * 1024;

@Controller('imports')
@UseGuards(OrgGuard)
export class ImportsController {
  constructor(private readonly svc: ImportsService) {}

  @Get()
  @RequireOrgRole(OrgRole.VIEWER)
  list(@CurrentOrgId() orgId: string) {
    return this.svc.list(orgId);
  }

  @Get(':id')
  @RequireOrgRole(OrgRole.VIEWER)
  get(@CurrentOrgId() orgId: string, @Param('id') id: string) {
    return this.svc.get(orgId, id);
  }

  @Get('templates/:kind')
  @RequireOrgRole(OrgRole.VIEWER)
  async template(@Param('kind') kind: string, @Res() res: Response) {
    const upper = kind.toUpperCase();
    if (!['GRIDS', 'BUILDINGS', 'FEATURES'].includes(upper))
      throw new BadRequestException('Invalid template kind');
    const buf = await buildTemplate(upper as any);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${upper.toLowerCase()}-template.xlsx"`,
    );
    res.send(buf);
  }

  @Post(':kind')
  @RequireOrgRole(OrgRole.EDITOR)
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_SIZE } }))
  upload(
    @Param('kind') kind: string,
    @Query('campusId') campusId: string,
    @UploadedFile() file: Express.Multer.File,
    @CurrentOrgId() orgId: string,
    @CurrentUser() user: AuthUser,
  ) {
    const upper = kind.toUpperCase();
    if (!['GRIDS', 'BUILDINGS', 'FEATURES'].includes(upper))
      throw new BadRequestException('Invalid import kind');
    if (!file) throw new BadRequestException('Missing file');
    if (!campusId) throw new BadRequestException('Missing campusId');
    return this.svc.run(upper as ImportKind, {
      orgId,
      userId: user.id,
      campusId,
      filename: file.originalname,
      buffer: file.buffer,
    });
  }
}
