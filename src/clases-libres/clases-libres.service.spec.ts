import { Test, TestingModule } from '@nestjs/testing';
import { ClasesLibresService } from './clases-libres.service';

describe('ClasesLibresService', () => {
  let service: ClasesLibresService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [ClasesLibresService],
    }).compile();

    service = module.get<ClasesLibresService>(ClasesLibresService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
