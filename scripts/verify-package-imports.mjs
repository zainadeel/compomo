#!/usr/bin/env node
/** Install the packed tarball and load every supported public runtime surface. */
import { verifyLintPackage } from './verify-lint-package.mjs';
import { verifyFrameworkConsumers } from './verify-framework-consumers.mjs';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';

const repoRoot = resolve(fileURLToPath(new URL('..', import.meta.url)));
const pkg = JSON.parse(
  execFileSync('node', ['-e', "process.stdout.write(require('fs').readFileSync('package.json'))"], {
    cwd: repoRoot,
    encoding: 'utf8',
  })
);
const packDir = mkdtempSync(join(tmpdir(), 'ds-mo-pack-'));
const smokeDir = mkdtempSync(join(tmpdir(), 'ds-mo-consumer-'));
const npmEnv = { ...process.env, npm_config_cache: join(tmpdir(), 'ds-mo-npm-cache') };

function installedVersion(packageName) {
  return JSON.parse(
    readFileSync(join(repoRoot, 'node_modules', packageName, 'package.json'), 'utf8')
  ).version;
}

function resultText(result) {
  return (
    result.content
      ?.filter(item => item.type === 'text')
      .map(item => item.text)
      .join('\n') ?? ''
  );
}

function assertCompatibleText(result, toolName) {
  if (!resultText(result).trim()) {
    throw new Error(`Packaged MCP tool lost its backward-compatible text response: ${toolName}`);
  }
}

async function verifyPackagedMcp(consumerDir, { clientOptions, expectedEra }) {
  const command = join(consumerDir, 'node_modules', '.bin', 'compomo-mcp');
  const transport = new StdioClientTransport({ command, cwd: consumerDir, stderr: 'pipe' });
  const client = new Client({ name: 'ds-mo-package-smoke', version: '1.0.0' }, clientOptions);
  let stderr = '';
  transport.stderr?.on('data', chunk => {
    stderr += chunk.toString();
  });

  try {
    await client.connect(transport);
    if (client.getProtocolEra() !== expectedEra) {
      throw new Error(
        `Packaged MCP connected through ${client.getProtocolEra() ?? 'unknown'} instead of ${expectedEra}.`
      );
    }
    const discover = client.getDiscoverResult();
    if (expectedEra === 'modern') {
      if (!discover?.supportedVersions?.includes('2026-07-28') || !discover.capabilities?.tools) {
        throw new Error('Packaged MCP discovery did not advertise the modern protocol and tools.');
      }
    } else if (discover !== undefined) {
      throw new Error('Legacy packaged MCP connection unexpectedly retained a discovery result.');
    }

    const serverInfo = client.getServerVersion();
    if (serverInfo?.name !== 'compomo' || serverInfo.version !== pkg.version) {
      throw new Error(
        `Packaged MCP reported ${serverInfo?.name ?? 'unknown'}@${serverInfo?.version ?? 'unknown'} instead of compomo@${pkg.version}.`
      );
    }

    const tools = await client.listTools();
    const toolNames = new Set(tools.tools.map(tool => tool.name));
    const expectedTools = [
      'list_components',
      'get_component',
      'get_setup_guide',
      'get_component_source',
      'list_patterns',
      'get_pattern',
    ];
    if (toolNames.size !== expectedTools.length) {
      throw new Error(
        `Packaged MCP advertised ${toolNames.size} tools instead of ${expectedTools.length}.`
      );
    }
    for (const name of expectedTools) {
      if (!toolNames.has(name)) throw new Error(`Missing packaged MCP tool: ${name}`);
    }

    for (const name of expectedTools) {
      const tool = tools.tools.find(candidate => candidate.name === name);
      if (!tool?.outputSchema)
        throw new Error(`Packaged MCP tool does not advertise structured output: ${name}`);
      if (
        tool.annotations?.readOnlyHint !== true ||
        tool.annotations?.destructiveHint !== false ||
        tool.annotations?.idempotentHint !== true ||
        tool.annotations?.openWorldHint !== false
      ) {
        throw new Error(`Packaged MCP tool does not advertise its read-only behavior: ${name}`);
      }
    }

    const componentResult = await client.callTool({
      name: 'get_component',
      arguments: { name: 'button-filled' },
    });
    if (
      componentResult.isError ||
      componentResult.structuredContent?.component?.name !== 'button-filled' ||
      !componentResult.structuredContent.component.meta?.intent?.useWhen?.length ||
      componentResult.structuredContent.component.files
    ) {
      throw new Error(
        'Packaged MCP did not return structured ButtonFilled metadata without source files.'
      );
    }
    assertCompatibleText(componentResult, 'get_component');

    const sourceResult = await client.callTool({
      name: 'get_component_source',
      arguments: { name: 'button-filled' },
    });
    if (
      sourceResult.isError ||
      sourceResult.structuredContent?.name !== 'button-filled' ||
      !sourceResult.structuredContent.files?.some(file => file.path.endsWith('ButtonFilled.tsx'))
    ) {
      throw new Error('Packaged MCP did not return structured ButtonFilled source files.');
    }
    assertCompatibleText(sourceResult, 'get_component_source');

    const setupResult = await client.callTool({
      name: 'get_setup_guide',
      arguments: {},
    });
    if (
      setupResult.isError ||
      !setupResult.structuredContent?.guide?.includes('@ds-mo/ui') ||
      !setupResult.structuredContent.guide.includes('@ds-mo/tokens')
    ) {
      throw new Error('Packaged MCP did not return the structured setup guide.');
    }
    assertCompatibleText(setupResult, 'get_setup_guide');

    const componentListResult = await client.callTool({
      name: 'list_components',
      arguments: { search: 'button' },
    });
    if (
      componentListResult.isError ||
      componentListResult.structuredContent?.query !== 'button' ||
      !componentListResult.structuredContent.components?.some(
        component => component.name === 'button-filled'
      )
    ) {
      throw new Error('Packaged MCP did not return a structured filtered component summary.');
    }
    assertCompatibleText(componentListResult, 'list_components');

    const patternListResult = await client.callTool({
      name: 'list_patterns',
      arguments: { search: 'menu' },
    });
    if (
      patternListResult.isError ||
      patternListResult.structuredContent?.query !== 'menu' ||
      !patternListResult.structuredContent.patterns?.some(
        pattern => pattern.id === 'pattern:menu-trigger'
      )
    ) {
      throw new Error('Packaged MCP did not return a structured filtered pattern summary.');
    }
    assertCompatibleText(patternListResult, 'list_patterns');

    const result = await client.callTool({
      name: 'get_pattern',
      arguments: { name: 'menu-trigger', framework: 'react' },
    });
    const text = resultText(result);
    if (
      result.isError ||
      !text.includes('pattern:menu-trigger') ||
      !text.includes('ViewMenu.tsx') ||
      result.structuredContent?.framework !== 'react' ||
      !result.structuredContent.pattern?.implementations?.react ||
      result.structuredContent.pattern.implementations.angular
    ) {
      throw new Error('Packaged MCP did not return the executable React menu-trigger recipe.');
    }
    assertCompatibleText(result, 'get_pattern');
  } catch (error) {
    if (stderr) error.message += `\nMCP stderr:\n${stderr}`;
    throw error;
  } finally {
    await client.close();
  }
}

try {
  const packOutput = execFileSync('npm', ['pack', '--pack-destination', packDir, '--json'], {
    cwd: repoRoot,
    encoding: 'utf8',
    env: npmEnv,
  });
  const [{ filename }] = JSON.parse(packOutput);
  const tarballPath = join(packDir, filename);
  writeFileSync(
    join(smokeDir, 'package.json'),
    JSON.stringify(
      {
        name: 'ds-mo-package-smoke',
        private: true,
        type: 'module',
        dependencies: {
          '@angular/common': installedVersion('@angular/common'),
          '@angular/compiler': installedVersion('@angular/compiler'),
          '@angular/core': installedVersion('@angular/core'),
          '@angular/forms': installedVersion('@angular/forms'),
          '@angular/platform-browser': installedVersion('@angular/platform-browser'),
          '@ds-mo/icons': installedVersion('@ds-mo/icons'),
          '@ds-mo/tokens': installedVersion('@ds-mo/tokens'),
          '@ds-mo/ui': `file:${tarballPath}`,
          react: installedVersion('react'),
          'react-dom': installedVersion('react-dom'),
          typescript: installedVersion('typescript'),
          vue: installedVersion('vue'),
        },
      },
      null,
      2
    )
  );
  execFileSync('npm', ['install', '--ignore-scripts', '--no-audit', '--no-fund'], {
    cwd: smokeDir,
    stdio: 'inherit',
    env: npmEnv,
  });

  const smokeSource = `
    globalThis.HTMLElement = class HTMLElement {};
    globalThis.customElements = { get() {}, define() {} };
    await import('@angular/compiler');
    const native = await import('@ds-mo/ui/components/ds-button-filled.js');
    await import('@ds-mo/ui/components/ds-image-pan-zoom.js');
    await import('@ds-mo/ui/components/ds-file-upload.js');
    await import('@ds-mo/ui/components/ds-document-viewer.js');
    await import('@ds-mo/ui/components/ds-month-picker.js');
    await import('@ds-mo/ui/components/ds-carousel.js');
    await import('@ds-mo/ui/components/ds-gallery.js');
    await import('@ds-mo/ui/components/ds-reorderable-list.js');
    const angular = await import('@ds-mo/ui/angular');
    const angularComponent = await import('@ds-mo/ui/angular/ds-button-filled');
    const react = await import('@ds-mo/ui/react');
    const vue = await import('@ds-mo/ui/vue');
    const shell = await import('@ds-mo/ui/shell');
    const toast = await import('@ds-mo/ui/toast');
    const utils = await import('@ds-mo/ui/utils');
    const agent = await import('@ds-mo/ui/agent', { with: { type: 'json' } });
    const patterns = await import('@ds-mo/ui/agent/patterns', { with: { type: 'json' } });
    const numericElement = { value: '', disabled: false };
    const numericAccessor = new angular.NumericValueAccessor({ nativeElement: numericElement });
    let numericResult;
    numericAccessor.registerOnChange(value => { numericResult = value; });
    numericAccessor.writeValue(12.5);
    if (numericElement.value !== 12.5) throw new Error('Numeric form write lost its number');
    numericAccessor.handleChangeEvent('7.25');
    if (numericResult !== 7.25) throw new Error('Numeric form edits must emit numbers');
    numericAccessor.handleChangeEvent('');
    if (numericResult !== null) throw new Error('Empty numeric form edits must emit null');
    const sliderElement = { value: 0, disabled: false };
    const sliderAccessor = new angular.SelectValueAccessor({ nativeElement: sliderElement });
    let sliderResult;
    sliderAccessor.registerOnChange(value => { sliderResult = value; });
    sliderAccessor.writeValue([20, 75]);
    sliderAccessor.handleChangeEvent([0, 100]);
    if (JSON.stringify(sliderElement.value) !== '[20,75]' || JSON.stringify(sliderResult) !== '[0,100]') {
      throw new Error('Slider range form values must preserve both numbers');
    }
    const { readFileSync } = await import('node:fs');
    const controlElevationCss = readFileSync(
      new URL(import.meta.resolve('@ds-mo/ui/control-elevation.css')),
      'utf8',
    );
    const tableCss = readFileSync(
      new URL(import.meta.resolve('@ds-mo/ui/table.css')),
      'utf8',
    );
    for (const [surface, value] of [
      ['native', native.DsButtonFilled],
      ['angular', angular.DsButtonFilled],
      ['angular component subpath', angularComponent.DsButtonFilled],
      ['angular forms', angular.TextValueAccessor],
      ['angular numeric forms', angular.NumericValueAccessor],
      ['angular radio tile', angular.DsRadioTile],
      ['react radio tile', react.DsRadioTile],
      ['vue radio tile', vue.DsRadioTile],
      ['react', react.DsButtonFilled],
      ['vue', vue.DsButtonFilled],
      ['shell', shell.normalizeShellGradientPreset],
      ['shell swatch presets', shell.shellGradientPickerSections?.().flatMap(section => section.options).length],
      ['toast manager', toast.toastManager?.add],
      ['toast manager factory', toast.createToastManager],
      ['utils', utils.resolveCssLengthPx],
      [
        'control elevation stylesheet',
        controlElevationCss.includes('.ds-control-elevation--floating'),
      ],
      ['table stylesheet', tableCss.includes('.ds-table__table')],
      ['agent manifest', agent.default?.entries?.length],
      ['agent pattern manifest', patterns.default?.entries?.length],
    ]) {
      if (value == null) throw new Error('Missing ' + surface + ' export');
    }
  `;
  execFileSync('node', ['--input-type=module', '--eval', smokeSource], {
    cwd: smokeDir,
    stdio: 'inherit',
  });
  const typeSmokeSource = `
    import type {
      AgentQuestionType,
      AgentQuestionChoice,
      AgentQuestion,
      AgentQuestionAnswer,
      AgentQuestionnaireStatus,
      AgentQuestionnaireLabels,
      AgentQuestionnaireAnswerEventDetail,
      AgentQuestionnaireCancelEventDetail,
      AgentQuestionnaireResponsePart,
    } from '@ds-mo/ui';
    import type {
      AgentQuestionType as EntryQuestionType,
      AgentQuestionChoice as EntryQuestionChoice,
      AgentQuestionnaireResponsePart as EntryQuestionnaireResponsePart,
    } from '@ds-mo/ui/components/ds-agent-questionnaire.js';

    const questionType: AgentQuestionType & EntryQuestionType = 'single';
    const choice: AgentQuestionChoice & EntryQuestionChoice = {
      value: 'fleet',
      label: 'Fleet',
    };
    const question: AgentQuestion = {
      id: 'scope',
      type: questionType,
      question: 'Which scope?',
      choices: [choice],
    };
    const answer: AgentQuestionAnswer = { questionId: question.id, value: choice.value };
    const status: AgentQuestionnaireStatus = 'answered';
    const labels = {} as AgentQuestionnaireLabels;
    const answerDetail = {} as AgentQuestionnaireAnswerEventDetail;
    const cancelDetail = {} as AgentQuestionnaireCancelEventDetail;
    const part: AgentQuestionnaireResponsePart & EntryQuestionnaireResponsePart = {
      id: 'questionnaire',
      type: 'questionnaire',
      requestId: 'request-1',
      questions: [question],
      answers: [answer],
      status,
    };
    void [labels, answerDetail, cancelDetail, part];
  `;
  writeFileSync(join(smokeDir, 'type-smoke.ts'), typeSmokeSource);
  execFileSync(
    join(smokeDir, 'node_modules', '.bin', 'tsc'),
    [
      '--noEmit',
      '--strict',
      '--skipLibCheck',
      '--target',
      'ES2022',
      '--module',
      'NodeNext',
      '--moduleResolution',
      'NodeNext',
      'type-smoke.ts',
    ],
    { cwd: smokeDir, stdio: 'inherit' }
  );
  await verifyPackagedMcp(smokeDir, {
    clientOptions: { versionNegotiation: { mode: 'auto' } },
    expectedEra: 'modern',
  });
  await verifyPackagedMcp(smokeDir, {
    clientOptions: undefined,
    expectedEra: 'legacy',
  });
  verifyLintPackage(smokeDir, repoRoot, npmEnv);
  if (process.argv.includes('--browser')) await verifyFrameworkConsumers(smokeDir);
  console.log(
    '✅ Packed native, Angular, React, Vue, shell, toast, utils, agent, and MCP entry points load successfully.'
  );
} finally {
  rmSync(packDir, { recursive: true, force: true });
  rmSync(smokeDir, { recursive: true, force: true });
}
