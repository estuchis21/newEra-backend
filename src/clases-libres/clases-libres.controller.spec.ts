import { Test, TestingModule } from '@nestjs/testing';
import { ClasesLibresController } from './clases-libres.controller';

describe('ClasesLibresController', () => {
  let controller: ClasesLibresController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [ClasesLibresController],
    }).compile();

    controller = module.get<ClasesLibresController>(ClasesLibresController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});
