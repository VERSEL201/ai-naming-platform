/**
 * 起名历史查询接口：返回最近 20 条记录
 */
module.exports = async function handler(req, res) {
  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_ANON_KEY) {
    res.status(200).json({ data: [], message: '未配置 Supabase 环境变量' });
    return;
  }

  let supabase;
  try {
    const { createClient } = require('@supabase/supabase-js');
    supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_ANON_KEY);
  } catch (e) {
    res.status(200).json({ data: [], message: 'Supabase 客户端未安装：' + e.message });
    return;
  }

  const { data, error } = await supabase
    .from('name_history')
    .select('id, user_requirement, name_result, model_name, created_at')
    .order('created_at', { ascending: false })
    .limit(20);

  if (error) {
    res.status(500).json({ data: [], error: error.message });
    return;
  }

  res.status(200).json({ data });
};
