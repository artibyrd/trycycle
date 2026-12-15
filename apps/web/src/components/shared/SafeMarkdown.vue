<script setup lang="ts">
import { computed, type HTMLAttributes } from 'vue';
import { parseSafeMarkdown } from '@trycycle/shared';
import { cn } from '@/lib/utils';

const props = defineProps<{
  source: string;
  emptyText?: string;
  class?: HTMLAttributes['class'];
}>();

const blocks = computed(() => parseSafeMarkdown(props.source));
</script>

<template>
  <div :class="cn('space-y-2.5 text-sm leading-relaxed text-foreground', props.class)">
    <p v-if="blocks.length === 0 && props.emptyText" class="italic text-muted-foreground">
      {{ props.emptyText }}
    </p>

    <template v-for="(block, bIdx) in blocks" :key="bIdx">
      <h1
        v-if="block.type === 'heading' && block.level === 1"
        class="text-lg font-semibold tracking-tight text-foreground"
      >
        <template v-for="(node, nIdx) in block.inlines" :key="nIdx">
          <strong v-if="node.type === 'bold'" class="font-semibold">{{ node.text }}</strong>
          <code
            v-else-if="node.type === 'code'"
            class="rounded bg-muted px-1.5 py-0.5 font-mono text-xs text-primary"
          >
            {{ node.text }}
          </code>
          <a
            v-else-if="node.type === 'link'"
            :href="node.href"
            target="_blank"
            rel="noopener noreferrer"
            class="text-primary underline underline-offset-4 hover:text-primary/80"
          >
            {{ node.label }}
          </a>
          <template v-else>{{ node.text }}</template>
        </template>
      </h1>

      <h2
        v-else-if="block.type === 'heading' && block.level === 2"
        class="text-base font-semibold tracking-tight text-foreground"
      >
        <template v-for="(node, nIdx) in block.inlines" :key="nIdx">
          <strong v-if="node.type === 'bold'" class="font-semibold">{{ node.text }}</strong>
          <code
            v-else-if="node.type === 'code'"
            class="rounded bg-muted px-1.5 py-0.5 font-mono text-xs text-primary"
          >
            {{ node.text }}
          </code>
          <a
            v-else-if="node.type === 'link'"
            :href="node.href"
            target="_blank"
            rel="noopener noreferrer"
            class="text-primary underline underline-offset-4 hover:text-primary/80"
          >
            {{ node.label }}
          </a>
          <template v-else>{{ node.text }}</template>
        </template>
      </h2>

      <h3
        v-else-if="block.type === 'heading' && block.level === 3"
        class="text-sm font-semibold tracking-tight text-foreground"
      >
        <template v-for="(node, nIdx) in block.inlines" :key="nIdx">
          <strong v-if="node.type === 'bold'" class="font-semibold">{{ node.text }}</strong>
          <code
            v-else-if="node.type === 'code'"
            class="rounded bg-muted px-1.5 py-0.5 font-mono text-xs text-primary"
          >
            {{ node.text }}
          </code>
          <a
            v-else-if="node.type === 'link'"
            :href="node.href"
            target="_blank"
            rel="noopener noreferrer"
            class="text-primary underline underline-offset-4 hover:text-primary/80"
          >
            {{ node.label }}
          </a>
          <template v-else>{{ node.text }}</template>
        </template>
      </h3>

      <p v-else-if="block.type === 'paragraph'" class="text-sm text-foreground/90">
        <template v-for="(node, nIdx) in block.inlines" :key="nIdx">
          <strong v-if="node.type === 'bold'" class="font-semibold text-foreground">{{
            node.text
          }}</strong>
          <code
            v-else-if="node.type === 'code'"
            class="rounded bg-muted px-1.5 py-0.5 font-mono text-xs text-primary"
          >
            {{ node.text }}
          </code>
          <a
            v-else-if="node.type === 'link'"
            :href="node.href"
            target="_blank"
            rel="noopener noreferrer"
            class="text-primary underline underline-offset-4 hover:text-primary/80"
          >
            {{ node.label }}
          </a>
          <template v-else>{{ node.text }}</template>
        </template>
      </p>

      <ul v-else-if="block.type === 'bullet-list'" class="list-disc space-y-1 pl-5 text-sm">
        <li v-for="(itemInlines, iIdx) in block.items" :key="iIdx" class="text-foreground/90">
          <template v-for="(node, nIdx) in itemInlines" :key="nIdx">
            <strong v-if="node.type === 'bold'" class="font-semibold text-foreground">{{
              node.text
            }}</strong>
            <code
              v-else-if="node.type === 'code'"
              class="rounded bg-muted px-1.5 py-0.5 font-mono text-xs text-primary"
            >
              {{ node.text }}
            </code>
            <a
              v-else-if="node.type === 'link'"
              :href="node.href"
              target="_blank"
              rel="noopener noreferrer"
              class="text-primary underline underline-offset-4 hover:text-primary/80"
            >
              {{ node.label }}
            </a>
            <template v-else>{{ node.text }}</template>
          </template>
        </li>
      </ul>

      <ul v-else-if="block.type === 'checklist'" class="space-y-1.5 text-sm">
        <li
          v-for="(item, iIdx) in block.items"
          :key="iIdx"
          class="flex items-start gap-2 text-foreground/90"
        >
          <input
            type="checkbox"
            :checked="item.checked"
            disabled
            class="mt-1 h-3.5 w-3.5 rounded border-border bg-background accent-primary"
          />
          <span :class="item.checked ? 'line-through text-muted-foreground' : ''">
            <template v-for="(node, nIdx) in item.inlines" :key="nIdx">
              <strong v-if="node.type === 'bold'" class="font-semibold text-foreground">{{
                node.text
              }}</strong>
              <code
                v-else-if="node.type === 'code'"
                class="rounded bg-muted px-1.5 py-0.5 font-mono text-xs text-primary"
              >
                {{ node.text }}
              </code>
              <a
                v-else-if="node.type === 'link'"
                :href="node.href"
                target="_blank"
                rel="noopener noreferrer"
                class="text-primary underline underline-offset-4 hover:text-primary/80"
              >
                {{ node.label }}
              </a>
              <template v-else>{{ node.text }}</template>
            </template>
          </span>
        </li>
      </ul>
    </template>
  </div>
</template>
