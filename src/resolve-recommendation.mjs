const species=['red','yellow','blue','purple','white','winged','rock','ice'];
const assert=(ok,message,status=400)=>{if(!ok)throw Object.assign(new Error(message),{status})};
export function resolveRecommendation(x,state){
  assert(x.confirmed===true,'請確認遊戲已實際完成。',400);
  const plan=state.dailyPlan;
  assert(plan&&x.planDate===plan.date,'每日清單已更新，請重新整理後確認。',409);
  const a=plan.accounts[x.account],row=[...(a?.release??[]),...(a?.acquire??[])].find(r=>r.id===x.recommendationId);
  assert(a?.available,'此帳號目前需要重新核對。',409);
  if(!row){
    const goldReview=a.strategy?.goldReview?.find(r=>r.id===x.recommendationId);
    if(goldReview){
      assert(x.goldReviewConfirmed===true,'請確認已實際放生非最愛個體，並保留同款金心最高者。',400);
      const quantity=x.goldReviewQuantity;
      assert(Number.isInteger(quantity)&&quantity>0&&quantity<=goldReview.quantity,'金心重複款放生數量超過本次推薦。',409);
      return {action:{account:x.account,kind:'inventoryRelease',color:species.indexOf(goldReview.species),quantity,confirmed:true,releaseDetail:{kind:'ordinary',category:goldReview.category,series:goldReview.series}},goldReview};
    }
    const review=a.strategy?.review.find(r=>r.id===x.recommendationId&&(r.tier==='check'||r.tier==='conditional'));
    assert(review?.releaseDetail,'此建議已完成、已暫停或需要核對。',409);
    assert(x.reviewConfirmed===true,'請確認已在遊戲核對同一個體、非最愛、無金心，且實際完成放生。',400);
    return {action:{account:x.account,kind:'inventoryRelease',color:species.indexOf(review.species),quantity:1,confirmed:true,releaseDetail:review.releaseDetail},review};
  }
  assert(row.status==='pending','此建議已完成、已暫停或需要核對。',409);
  if(row.kind==='release'){
    const c=row.candidate;
    return {action:{account:x.account,kind:'inventoryRelease',color:species.indexOf(c.species),quantity:1,confirmed:true,releaseDetail:{kind:c.basis==='bare_covered'?'unadorned':'event',candidateId:c.id}}};
  }
  if(row.kind==='releaseGroup'){
    const g=row.group;
    return {action:{account:x.account,kind:'inventoryRelease',color:species.indexOf(g.species),quantity:1,confirmed:true,releaseDetail:{kind:g.kind,category:g.category,series:g.series}},...(g.reviewed?{reviewedEventGroup:g}:{})};
  }
  return {action:{account:x.account,kind:'collect',seedType:'normal',color:species.indexOf(row.target.species),seedDetail:{category:row.target.category}}};
}

