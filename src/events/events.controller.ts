import { Controller, Get, Param, NotFoundException } from '@nestjs/common';
import { EventsService } from './events.service.js';
import { Event } from './entities/event.entity.js';

@Controller('events')
export class EventsController {
  constructor(private readonly eventsService: EventsService) {}

  @Get()
  findAll(): Promise<Event[]> {
    return this.eventsService.findAll();
  }

  @Get(':id')
  async findOne(@Param('id') id: string): Promise<Event> {
    const event = await this.eventsService.findOne(id);

    if (!event) {
      throw new NotFoundException(`Event ${id} not found`);
    }

    return event;
  }
}
