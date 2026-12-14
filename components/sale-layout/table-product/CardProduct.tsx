// Librarires
import React, { useEffect, useState } from 'react';

// DTOs
import { RouteTransactionDescription } from '@/src/core/object-values/RouteTransactionDescription';
import tw from 'twrnc';

// UI components
import { View, Text, Pressable } from 'react-native';
import Icon from 'react-native-vector-icons/FontAwesome';
import ActionButton from '@/components/sale-layout/table-product/ActionButton';
import AutomatedCorrectionNumberInput from '@/components/shared-components/AutomatedCorrectionInput';
import { formatNumberAsAccountingCurrency } from '@/utils/string/utils';
import RouteTransactionDescriptionDTO from '@/src/application/dto/RouteTransactionDescriptionDTO';

const CardProduct = ({
    productName,
    price,
    amount,
    subtotal,
    item,
    onChangeAmount,
    onDeleteItem,
  }:{
    productName:string,
    price:number,
    amount:number,
    subtotal:number,
    item: RouteTransactionDescriptionDTO,
    onChangeAmount:any,
    onDeleteItem: any,
  }) => {

    const [inputValue, setInputValue] = useState(amount.toString());

    useEffect(() => {
      setInputValue(amount.toString());
    },[amount, inputValue]);

  // Handlers
  const handlerManualTextChange = async (input:number) => {
    await onChangeAmount(item, input);
  };

  const handleOnMinusOne = async () => {
    let newValue = item.amount - 1;
    if  (newValue >= 0) {
      await onChangeAmount(item, item.amount - 1);
      setInputValue((item.amount - 1).toString());
    }
  };

  const handleOnPlusOne = async () => {
    await onChangeAmount(item, item.amount + 1);
    setInputValue((item.amount + 1).toString());
  };

  const handleOnDeleteItem = async () => {
    await onDeleteItem(item);
  };

  return (
    <View style={tw`w-11/12 h-16
      bg-amber-200/75 border-solid border rounded-md
      flex flex-row justify-center items-center
      `}>
      <View style={tw`flex flex-row basis-3/12 justify-center`}>
        <Text style={tw`text-black text-base`}>{productName}</Text>
      </View>
      <View style={tw`flex flex-row basis-2/12 justify-center`}>
        <Text style={tw`text-black text-lg`}>{formatNumberAsAccountingCurrency(price)}</Text>
      </View>
      <View style={tw`flex flex-row basis-4/12 justify-around items-center`}>
        <ActionButton
          colorStyle={'bg-red-400'}
          colorPressedStyle={'bg-red-500'}
          onClick={handleOnMinusOne}>
          <Icon name="minus" style={tw`text-base text-center `} color="#000"/>
        </ActionButton>
        <View style={tw`w-14`}>
          <AutomatedCorrectionNumberInput
            amount={amount}
            onChangeAmount={handlerManualTextChange}
          />
        </View>
        <ActionButton
          colorStyle={'bg-blue-400'}
          colorPressedStyle={'bg-blue-500'}
          onClick={handleOnPlusOne}>
          <Icon name="plus" style={tw`text-base text-center`} color="#000"/>
        </ActionButton>
      </View>
      <View style={tw`flex flex-row basis-3/12 justify-center`}>
        <Text style={tw`text-black text-lg`}>{formatNumberAsAccountingCurrency(subtotal)}</Text>
      </View>
      <View style={tw`w-full h-full absolute bottom-2 left-2 flex flex-row justify-end items-start`}>
        <View>
          <Pressable
            onPress={() => { handleOnDeleteItem(); }}
            style={({pressed}) => [
              tw`h-8 w-8 flex justify-center items-center rounded-full`,
              pressed ? tw`bg-red-500` : tw`bg-red-400`,
            ]}>
            <Icon name={'remove'} style={tw`text-white`}/>
          </Pressable>
        </View>
      </View>
    </View>
  );
};

export default CardProduct;
