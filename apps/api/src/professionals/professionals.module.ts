import { Module } from '@nestjs/common';
import { ProfessionalsService } from './professionals.service.js';

@Module({
  providers: [ProfessionalsService],
  exports: [ProfessionalsService],
})
export class ProfessionalsModule {}
