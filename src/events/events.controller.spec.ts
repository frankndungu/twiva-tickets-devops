import { NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { CreateEventDto } from './dto/create-event.dto.js';
import type { Event } from './entities/event.entity.js';
import { EventsController } from './events.controller.js';
import { EventsService } from './events.service.js';

describe('EventsController', () => {
  let controller: EventsController;
  const service = { findAll: vi.fn(), findOne: vi.fn(), create: vi.fn() };
  const event = { id: '01JEXAMPLE0000000000000000' } as Event;

  beforeEach(async () => {
    vi.clearAllMocks();
    const moduleRef = await Test.createTestingModule({
      controllers: [EventsController],
      providers: [{ provide: EventsService, useValue: service }],
    }).compile();
    controller = moduleRef.get(EventsController);
  });

  it('findAll returns what the service lists', async () => {
    service.findAll.mockResolvedValue([event]);
    await expect(controller.findAll()).resolves.toEqual([event]);
  });

  it('findOne asks the service for that id', async () => {
    service.findOne.mockResolvedValue(event);
    await expect(controller.findOne(event.id)).resolves.toBe(event);
    expect(service.findOne).toHaveBeenCalledWith(event.id);
  });

  it('findOne lets the NotFoundException through to Nest', async () => {
    service.findOne.mockRejectedValue(new NotFoundException());
    await expect(controller.findOne(event.id)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('create passes the validated body to the service', async () => {
    const dto = { title: 'Nairobi Jazz Nights' } as CreateEventDto;
    service.create.mockResolvedValue(event);

    await expect(controller.create(dto)).resolves.toBe(event);
    expect(service.create).toHaveBeenCalledWith(dto);
  });
});
