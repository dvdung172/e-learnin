import type { PipeTransform } from '@nestjs/common';
import { z } from 'zod';
import { ApiProblem } from './problem.ts';

const noQuery = z.strictObject({});

export class EmptyQueryPipe implements PipeTransform<unknown, object> {
  transform(value: unknown): object {
    const result = noQuery.safeParse(value);
    if (!result.success) throw new ApiProblem('INVALID_REQUEST');
    return result.data;
  }
}
