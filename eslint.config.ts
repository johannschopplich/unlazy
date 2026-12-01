import antfu, { react, solid } from '@antfu/eslint-config'

export default antfu({
  stylistic: false,
  vue: true,
  svelte: true,
  ignores: ['**/.svelte-kit/**'],
})
  .append(
    react({
      files: ['packages/react/**/*.{ts,tsx}'],
    }),
  )
  .append(
    solid({
      files: ['packages/solid/**/*.{ts,tsx}'],
    }),
  )
  .append({
    rules: {
      // Ignore rules clashing with Oxfmt
      'unicorn/number-literal-case': 'off',
      'vue/html-closing-bracket-newline': 'off',
      'vue/html-indent': 'off',
      'vue/html-quotes': 'off',
      'vue/html-self-closing': 'off',
      'vue/multiline-html-element-content-newline': 'off',
      'vue/singleline-html-element-content-newline': 'off',

      'no-console': 'off',
    },
  })
