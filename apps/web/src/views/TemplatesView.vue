<script setup lang="ts">
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
</script>

<template>
  <div class="space-y-6">
    <div class="flex items-center justify-between">
      <div>
        <h1 class="text-2xl font-bold tracking-tight">Named Day Templates</h1>
        <p class="text-sm text-muted-foreground">
          Weekday routine blueprints with per-date 1-click overrides.
        </p>
      </div>
      <Badge variant="outline"> Milestone 2 </Badge>
    </div>

    <Card>
      <CardHeader>
        <CardTitle>Template Editor Coming Next</CardTitle>
        <CardDescription>
          Define Workday, Weekend, or Travel day templates with fixed and flexible slots.
        </CardDescription>
      </CardHeader>
      <CardContent class="text-sm text-muted-foreground">
        Dexie `dayTemplates` storage and D1 delta sync are already wired and ready.
      </CardContent>
    </Card>
  </div>
</template>
