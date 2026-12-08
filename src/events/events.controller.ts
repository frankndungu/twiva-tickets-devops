import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { ParseUlidPipe } from '../common/pipes/parse-ulid.pipe.js';
import { CreateEventDto } from './dto/create-event.dto.js';
import { Event } from './entities/event.entity.js';
import { EventsService } from './events.service.js';

@Controller('events')
export class EventsController {
  constructor(private readonly eventsService: EventsService) {}

  @Get()
  findAll(): Promise<Event[]> {
    return this.eventsService.findAll();
  }

  @Get(':id')
  findOne(@Param('id', ParseUlidPipe) id: string): Promise<Event> {
    return this.eventsService.findOne(id);
  }

  @Post()
  create(@Body() dto: CreateEventDto): Promise<Event> {
    return this.eventsService.create(dto);
  }
}
