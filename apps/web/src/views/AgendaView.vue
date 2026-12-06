<script setup lang="ts">
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
</script>

<template>
  <div class="space-y-6">
    <div class="flex items-center justify-between">
      <div>
        <h1 class="text-2xl font-bold tracking-tight">Time Scroll</h1>
        <p class="text-sm text-muted-foreground">
          Companion linear agenda view synchronized with the 24h donut clock.
        </p>
      </div>
      <Badge variant="outline"> Milestone 3 </Badge>
    </div>

    <Card>
      <CardHeader>
        <CardTitle>Linear Agenda View</CardTitle>
        <CardDescription>
          Shows today's scheduled blocks, open gaps, and fatigue projections in chronological order.
        </CardDescription>
      </CardHeader>
      <CardContent class="text-sm text-muted-foreground">
        Dexie `timeBlocks` and `dailyLogs` tables are initialized and ready for Milestone 3.
      </CardContent>
    </Card>
  </div>
</template>
